const mongoose = require("mongoose");

const jobApplicationSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    resumeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Resume",
      index: true,
    },
    versionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "ResumeVersion",
    },
    jobTitle: {
      type: String,
      required: true,
      trim: true,
    },
    company: {
      type: String,
      required: true,
      trim: true,
    },
    location: {
      type: String,
      default: "",
    },
    salary: {
      type: String,
      default: "",
    },
    jobUrl: {
      type: String,
      default: "",
      trim: true,
    },
    status: {
      type: String,
      enum: ["saved", "applied", "interviewing", "offer", "rejected"],
      default: "applied",
      index: true,
    },
    appliedDate: {
      type: Date,
      default: Date.now,
    },
    jobDescription: {
      type: String,
      default: "",
    },
    matchScore: {
      type: Number,
      min: 0,
      max: 100,
      default: null,
    },
    matchDetails: {
      matchPercentage: Number,
      matchedSkills: [String],
      missingSkills: [String],
      alignmentVerdict: String,
    },
    notes: {
      type: String,
      default: "",
    },
    source: {
      type: String,
      enum: ["extension", "web", "manual", "scraper"],
      default: "extension",
    },
    interviewRounds: [
      {
        roundName: String,
        date: Date,
        notes: String,
      },
    ],
  },
  { timestamps: true }
);

module.exports = mongoose.model("JobApplication", jobApplicationSchema);
