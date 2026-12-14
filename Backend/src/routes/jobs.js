const express = require("express");
const { z } = require("zod");
const asyncHandler = require("../utils/asyncHandler");
const ApiError = require("../utils/ApiError");
const { requireAuth } = require("../middleware/auth");
const { validate } = require("../middleware/validate");
const { scrapeJobDescription } = require("../services/jobScraperService");
const { computeJobDescriptionMatch, processReasoning } = require("../services/reasoningLayer");
const Resume = require("../models/Resume");
const ResumeVersion = require("../models/ResumeVersion");

const router = express.Router();
router.use(requireAuth);

const scrapeSchema = z.object({
  url: z.string().trim().url({ message: "A valid job URL (http:// or https://) is required" }),
});

const matchSchema = z.object({
  resumeId: z.string().optional(),
  versionId: z.string().optional(),
  rawText: z.string().optional(),
  jobUrl: z.string().url().optional(),
  jobDescription: z.string().optional(),
  targetRole: z.string().optional(),
  provider: z.enum(["cloud", "local", "auto"]).default("auto"),
  privacyMode: z.boolean().default(false),
});

/**
 * Real-time Job Description Web Scraper
 */
router.post(
  "/scrape",
  validate(scrapeSchema),
  asyncHandler(async (req, res) => {
    const { url } = req.body;
    const scraped = await scrapeJobDescription(url);
    res.json({ success: true, data: scraped });
  })
);

/**
 * On-the-fly Job Description vs Resume Match & Reasoning
 */
router.post(
  "/match",
  validate(matchSchema),
  asyncHandler(async (req, res) => {
    let resumeText = req.body.rawText;

    if (!resumeText && req.body.resumeId) {
      const resume = await Resume.findOne({
        _id: req.body.resumeId,
        userId: req.user.id,
      });
      if (!resume) throw ApiError.notFound("Resume not found");

      let versionId = req.body.versionId || resume.currentVersionId;
      if (!versionId) {
        const latest = await ResumeVersion.findOne({ resumeId: resume._id }).sort({ versionNumber: -1 });
        if (latest) versionId = latest._id;
      }
      if (!versionId) throw ApiError.badRequest("No resume version available");

      const version = await ResumeVersion.findOne({ _id: versionId, resumeId: resume._id });
      if (!version) throw ApiError.notFound("Version not found");
      resumeText = version.rawText;
    }

    if (!resumeText) {
      throw ApiError.badRequest("Either rawText or a valid resumeId is required");
    }

    let jobDesc = req.body.jobDescription;
    let jobMeta = null;

    if (!jobDesc && req.body.jobUrl) {
      const scraped = await scrapeJobDescription(req.body.jobUrl);
      jobDesc = scraped.description;
      jobMeta = scraped;
    }

    if (!jobDesc) {
      throw ApiError.badRequest("Either jobDescription text or a valid jobUrl is required");
    }

    const reasoningResult = await processReasoning({
      rawText: resumeText,
      targetRole: req.body.targetRole || jobMeta?.title,
      jobDescription: jobDesc,
      jobUrl: req.body.jobUrl,
      provider: req.body.provider,
      privacyMode: req.body.privacyMode,
    });

    res.json({
      success: true,
      job: jobMeta || {
        title: req.body.targetRole || "Specified Role",
        description: jobDesc.slice(0, 1000),
      },
      match: reasoningResult.jobMatch,
      analysis: reasoningResult.analysis,
      model: reasoningResult.model,
      isLocal: reasoningResult.isLocal || false,
      privacyPreserved: reasoningResult.privacyPreserved || false,
    });
  })
);

module.exports = router;
