const express = require("express");
const { z } = require("zod");
const mongoose = require("mongoose");
const asyncHandler = require("../utils/asyncHandler");
const ApiError = require("../utils/ApiError");
const { requireAuth } = require("../middleware/auth");
const { validate } = require("../middleware/validate");
const JobApplication = require("../models/JobApplication");
const Resume = require("../models/Resume");
const ResumeVersion = require("../models/ResumeVersion");
const { scrapeJobDescription } = require("../services/jobScraperService");
const { computeJobDescriptionMatch } = require("../services/reasoningLayer");

const router = express.Router();
router.use(requireAuth);

const objectIdSchema = z
  .string()
  .refine((v) => mongoose.isValidObjectId(v), { message: "Invalid ID" });

const createApplicationSchema = z.object({
  jobTitle: z.string().trim().min(1, "Job title is required"),
  company: z.string().trim().min(1, "Company is required"),
  location: z.string().optional().default(""),
  salary: z.string().optional().default(""),
  jobUrl: z.string().optional().default(""),
  status: z.enum(["saved", "applied", "interviewing", "offer", "rejected"]).default("applied"),
  appliedDate: z.string().datetime().or(z.string()).optional(),
  jobDescription: z.string().optional().default(""),
  resumeId: objectIdSchema.optional(),
  versionId: objectIdSchema.optional(),
  matchScore: z.number().min(0).max(100).optional(),
  notes: z.string().optional().default(""),
  source: z.enum(["extension", "web", "manual", "scraper"]).default("manual"),
});

const trackAndMatchSchema = z.object({
  jobUrl: z.string().trim().optional(),
  jobTitle: z.string().trim().optional(),
  company: z.string().trim().optional(),
  location: z.string().optional(),
  salary: z.string().optional(),
  jobDescription: z.string().optional(),
  status: z.enum(["saved", "applied", "interviewing", "offer", "rejected"]).default("applied"),
  resumeId: objectIdSchema.optional(),
  versionId: objectIdSchema.optional(),
  notes: z.string().optional(),
  source: z.enum(["extension", "web", "manual", "scraper"]).default("extension"),
});

const updateApplicationSchema = z.object({
  jobTitle: z.string().trim().optional(),
  company: z.string().trim().optional(),
  location: z.string().optional(),
  salary: z.string().optional(),
  jobUrl: z.string().optional(),
  status: z.enum(["saved", "applied", "interviewing", "offer", "rejected"]).optional(),
  appliedDate: z.string().datetime().or(z.string()).optional(),
  jobDescription: z.string().optional(),
  notes: z.string().optional(),
  matchScore: z.number().min(0).max(100).optional(),
  interviewRounds: z
    .array(
      z.object({
        roundName: z.string(),
        date: z.string().datetime().or(z.string()).optional(),
        notes: z.string().optional(),
      })
    )
    .optional(),
});

/**
 * List all tracked job applications
 */
router.get(
  "/",
  asyncHandler(async (req, res) => {
    const { status, search } = req.query;
    const filter = { userId: req.user.id };

    if (status && status !== "all") {
      filter.status = status;
    }

    if (search && search.trim()) {
      const q = search.trim();
      filter.$or = [
        { jobTitle: { $regex: q, $options: "i" } },
        { company: { $regex: q, $options: "i" } },
        { location: { $regex: q, $options: "i" } },
      ];
    }

    const applications = await JobApplication.find(filter)
      .populate("resumeId", "title")
      .sort({ createdAt: -1 })
      .lean();

    res.json({ applications });
  })
);

/**
 * Get Application Funnel Statistics
 */
router.get(
  "/stats",
  asyncHandler(async (req, res) => {
    const apps = await JobApplication.find({ userId: req.user.id }).lean();

    const counts = {
      total: apps.length,
      saved: 0,
      applied: 0,
      interviewing: 0,
      offer: 0,
      rejected: 0,
    };

    let totalScore = 0;
    let scoredCount = 0;

    for (const app of apps) {
      if (counts[app.status] !== undefined) {
        counts[app.status]++;
      }
      if (typeof app.matchScore === "number") {
        totalScore += app.matchScore;
        scoredCount++;
      }
    }

    const avgMatchScore = scoredCount > 0 ? Math.round(totalScore / scoredCount) : 0;
    const responseRate =
      counts.total > 0
        ? Math.round(((counts.interviewing + counts.offer) / (counts.applied + counts.interviewing + counts.offer || 1)) * 100)
        : 0;

    res.json({
      ...counts,
      avgMatchScore,
      responseRate,
    });
  })
);

/**
 * Track and match job application (One-click Extension & Quick Scraper endpoint)
 */
router.post(
  "/track-and-match",
  validate(trackAndMatchSchema),
  asyncHandler(async (req, res) => {
    let {
      jobUrl,
      jobTitle,
      company,
      location,
      salary,
      jobDescription,
      status = "applied",
      resumeId,
      versionId,
      notes,
      source = "extension",
    } = req.body;

    // 1. Scrape missing job details if URL provided
    if (jobUrl && (!jobTitle || !company || !jobDescription || jobDescription.length < 50)) {
      try {
        const scraped = await scrapeJobDescription(jobUrl);
        if (!jobTitle) jobTitle = scraped.title;
        if (!company) company = scraped.company;
        if (!location) location = scraped.location;
        if (!salary) salary = scraped.salary;
        if (!jobDescription) jobDescription = scraped.description;
      } catch (err) {
        console.warn("Auto-scrape fallback in track-and-match:", err.message);
      }
    }

    if (!jobTitle) jobTitle = "Job Posting";
    if (!company) company = "Unknown Company";

    // 2. Select resume to calculate match score
    let targetResumeId = resumeId;
    let targetVersionId = versionId;
    let resumeText = "";

    if (!targetResumeId) {
      // Find user's most recently updated resume
      const defaultResume = await Resume.findOne({ userId: req.user.id }).sort({ updatedAt: -1 });
      if (defaultResume) {
        targetResumeId = defaultResume._id;
        targetVersionId = defaultResume.currentVersionId;
      }
    }

    if (targetResumeId) {
      const version = targetVersionId
        ? await ResumeVersion.findById(targetVersionId)
        : await ResumeVersion.findOne({ resumeId: targetResumeId }).sort({ versionNumber: -1 });

      if (version) {
        targetVersionId = version._id;
        resumeText = version.rawText;
      }
    }

    // 3. Compute real-time ATS match if description & resume are present
    let matchScore = null;
    let matchDetails = null;

    if (resumeText && jobDescription) {
      const match = computeJobDescriptionMatch(resumeText, jobDescription);
      if (match) {
        matchScore = match.matchPercentage;
        matchDetails = match;
      }
    }

    // 4. Save Job Application
    const application = await JobApplication.create({
      userId: req.user.id,
      resumeId: targetResumeId || null,
      versionId: targetVersionId || null,
      jobTitle,
      company,
      location: location || "",
      salary: salary || "",
      jobUrl: jobUrl || "",
      status,
      appliedDate: new Date(),
      jobDescription: jobDescription || "",
      matchScore,
      matchDetails,
      notes: notes || "",
      source,
    });

    res.status(201).json({
      success: true,
      application,
      matchScore,
      matchDetails,
    });
  })
);

/**
 * Standard Create Application
 */
router.post(
  "/",
  validate(createApplicationSchema),
  asyncHandler(async (req, res) => {
    const application = await JobApplication.create({
      ...req.body,
      userId: req.user.id,
    });
    res.status(201).json({ application });
  })
);

/**
 * Get Application by ID
 */
router.get(
  "/:id",
  validate(z.object({ id: objectIdSchema }), "params"),
  asyncHandler(async (req, res) => {
    const application = await JobApplication.findOne({
      _id: req.params.id,
      userId: req.user.id,
    }).populate("resumeId", "title");

    if (!application) throw ApiError.notFound("Application not found");
    res.json({ application });
  })
);

/**
 * Update Application
 */
router.patch(
  "/:id",
  validate(z.object({ id: objectIdSchema }), "params"),
  validate(updateApplicationSchema),
  asyncHandler(async (req, res) => {
    const application = await JobApplication.findOneAndUpdate(
      { _id: req.params.id, userId: req.user.id },
      { $set: req.body },
      { new: true, runValidators: true }
    );

    if (!application) throw ApiError.notFound("Application not found");
    res.json({ application });
  })
);

/**
 * Delete Application
 */
router.delete(
  "/:id",
  validate(z.object({ id: objectIdSchema }), "params"),
  asyncHandler(async (req, res) => {
    const application = await JobApplication.findOneAndDelete({
      _id: req.params.id,
      userId: req.user.id,
    });

    if (!application) throw ApiError.notFound("Application not found");
    res.json({ ok: true });
  })
);

module.exports = router;
