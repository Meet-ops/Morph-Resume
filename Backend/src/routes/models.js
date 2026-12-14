const express = require("express");
const { z } = require("zod");
const asyncHandler = require("../utils/asyncHandler");
const ApiError = require("../utils/ApiError");
const env = require("../config/env");
const { requireAuth } = require("../middleware/auth");
const { validate } = require("../middleware/validate");
const { checkLocalServerHealth } = require("../services/providers/localModelProvider");
const {
  prepareFineTuningDataset,
  startFineTuning,
  getFineTuningStatus,
} = require("../services/fineTuningService");

const router = express.Router();
router.use(requireAuth);

const startFineTuneSchema = z.object({
  model: z.string().optional().default("microsoft/Phi-3-mini-4k-instruct"),
  epochs: z.number().min(1).max(20).optional().default(3),
  dryRun: z.boolean().optional().default(false),
});

/**
 * Get Providers Health & Local Execution Status
 */
router.get(
  "/status",
  asyncHandler(async (req, res) => {
    const localHealth = await checkLocalServerHealth();

    res.json({
      cloud: {
        provider: "google-gemini",
        configured: Boolean(env.geminiApiKey),
        model: env.geminiModel,
      },
      local: {
        provider: localHealth.type,
        online: localHealth.online,
        availableModels: localHealth.models,
        recommendedModels: [
          "microsoft/Phi-3-mini-4k-instruct",
          "meta-llama/Llama-3.2-3B-Instruct",
          "qwen2.5:3b",
          "polymorph-ats:latest",
        ],
        privacyFirstMode: true,
      },
    });
  })
);

/**
 * Generate privacy-anonymized dataset for instruction fine-tuning
 */
router.post(
  "/fine-tune/prepare-dataset",
  asyncHandler(async (req, res) => {
    const result = await prepareFineTuningDataset();
    res.json({
      success: true,
      message: "Fine-tuning dataset created successfully with PII redaction.",
      ...result,
    });
  })
);

/**
 * Start fine-tuning a lightweight open-source model
 */
router.post(
  "/fine-tune/start",
  validate(startFineTuneSchema),
  asyncHandler(async (req, res) => {
    const result = await startFineTuning(req.body);
    res.json(result);
  })
);

/**
 * Get Fine-Tuning Job Status and Logs
 */
router.get(
  "/fine-tune/status",
  asyncHandler(async (req, res) => {
    const status = getFineTuningStatus();
    res.json({ status });
  })
);

module.exports = router;
