const express = require("express")
const { z } = require("zod")
const mongoose = require("mongoose")

const asyncHandler = require("../utils/asyncHandler.js")
const ApiError = require("../utils/ApiError.js")
const { requireAuth } = require("../middleware/auth.js")
const { validate } = require("../middleware/validate.js")
const { uploadPdf } = require("../middleware/upload.js")

const Resume = require("../models/Resume.js")
const ResumeVersion = require("../models/ResumeVersion.js")

const { analyzeLimiter } = require("../middleware/rateLimit.js")
const Analysis = require("../models/Analysis.js")
const { analyzeResume } = require("../services/geminiService.js")
const { processReasoning } = require("../services/reasoningLayer.js")

const { diffText, summarize } = require("../services/diffService.js");

const { extractText } = require("../services/pdfServices.js")
const { parseResume: parseStructured } = require("../services/structuredParser.js")

const router = express.Router();
router.use(requireAuth);

const objectIdSchema = z
    .string()
    .refine((v) => mongoose.isValidObjectId(v), { message: "Invalid ID" })

const idParam = z.object({ id: objectIdSchema })

async function loadOwnedResume(req) {
    const resume = await Resume.findOne({
        _id: req.params.id,
        userId: req.user.id,
    })
    if (!resume) throw ApiError.notFound("Resume not found")
    return resume;
}

async function loadVersion(resumeId, versionId) {
    const version = await ResumeVersion.findOne({ _id: versionId, resumeId })
    if (!version) throw ApiError.notFound("Version not found")
    return version;
}

router.post(
    "/",
    uploadPdf("file"),
    asyncHandler(async (req, res) => {
        const { text, meta } = await extractText(req.file.buffer);
        const parsedSections = await parseStructured(text);

        const title =
            (req.body.title || "").trim() ||
            req.file.originalname.replace(/\.pdf$/i, "") ||
            "Untitled Resume";

        const resume = await Resume.create({
            userId: req.user.id,
            title,
            latestVersionNumber: 1,
        });

        const version = await ResumeVersion.create({
            resumeId: resume._id,
            versionNumber: 1,
            label: "V1",
            rawText: text,
            parsedSections,
            sourceType: "upload",
            parentVersionId: null,
        });

        resume.currentVersionId = version._id;
        await resume.save();

        res.status(201).json({ resume, version, meta })
    }),
);

router.get(
    "/",
    asyncHandler(async (req, res) => {
        const resumes = await Resume.find({
            userId: req.user._id,
        })
            .sort({ updatedAt: -1 })
            .lean();
        res.json({ resumes });
    })
);

router.get(
    "/:id",
    validate(idParam, "param"),
    asyncHandler(async (req, res) => {
        const resume = await loadOwnedResume(req);
        const versions = await ResumeVersion.find({ resumeId: resume._id })
            .sort({ versionNumber: 1 })
            .select("-rawText")
            .lean();
        res.json({ resume, versions })
    })
)

router.get(
    "/:id/versions/:versionId",
    validate(
        z.object({ id: objectIdSchema, versionId: objectIdSchema }),
        "param"
    ),
    asyncHandler(async (req, res) => {
        const resume = await loadOwnedResume(req);
        const version = await loadVersion(resume._id, req.params.versionId);
        res.json({ version });
    })
);

router.delete(
    "/:id",
    validate(idParam, "param"),
    asyncHandler(async (req, res) => {
        const resume = await loadOwnedResume(req);
        await ResumeVersion.deleteMany({ resumeId: resume._id });
        await Analysis.deleteMany({ resumeId: resume._id });
        await resume.deleteOne();
        res.json({ ok: true });
    })
);

const analyzeBody = z.object({
    versionId: objectIdSchema.optional(),
    targetRole: z.string().trim().max(120).optional(),
    jobUrl: z.string().trim().url().optional(),
    jobDescription: z.string().trim().optional(),
    provider: z.enum(["cloud", "local", "auto"]).optional().default("auto"),
    privacyMode: z.boolean().optional().default(false),
})

router.post(
    "/:id/analyze",
    analyzeLimiter,
    validate(idParam, "param"),
    validate(analyzeBody),
    asyncHandler(async (req, res) => {
        const resume = await loadOwnedResume(req);

        let versionId = req.body.versionId || resume.currentVersionId;
        //Ex
        if (!versionId) {
            const latestVersion = await ResumeVersion.findOne({ resumeId: resume._id })
                .sort({ versionNumber: -1 });
            if (latestVersion) {
                versionId = latestVersion._id;
                resume.currentVersionId = versionId;
                await resume.save();
            }
        }
        //Ex
        if (!versionId) throw ApiError.badRequest("No version to analyze")
        const version = await loadVersion(resume._id, versionId)

        const result = await processReasoning({
            rawText: version.rawText,
            targetRole: req.body.targetRole,
            jobUrl: req.body.jobUrl,
            jobDescription: req.body.jobDescription,
            provider: req.body.provider,
            privacyMode: req.body.privacyMode,
        });

        const { analysis, model, promptTokens, responseTokens, scrapedJob, jobMatch, isLocal, privacyPreserved } = result;

        const saved = await Analysis.create({
            userId: req.user.id,
            resumeId: resume._id,
            versionId: version._id,
            atsScore: analysis.atsScore,
            scoreBreakdown: analysis.scoreBreakdown,
            issues: analysis.issues,
            strengths: analysis.strengths,
            bulletRewrites: analysis.bulletRewrites,
            keywordsPresent: analysis.keywordsPresent,
            keywordsMissing: analysis.keywordsMissing,
            summary: analysis.summary,
            model,
            isLocal: Boolean(isLocal),
            privacyPreserved: Boolean(privacyPreserved),
            jobPosting: scrapedJob || undefined,
            jobMatch: jobMatch || undefined,
            promptTokens,
            responseTokens,
        });

        version.latestAnalysisId = saved._id;
        await version.save();

        res.status(201).json({
            analysis: saved,
            jobMatch: jobMatch || undefined,
            scrapedJob: scrapedJob || undefined,
        });
    })
)

router.get(
    "/:id/analyses",
    validate(idParam, "param"),
    asyncHandler(async (req, res) => {
        const resume = await loadOwnedResume(req);
        const analyses = await Analysis.find({ resumeId: resume._id })
            .sort({ createdAt: -1 })
            .lean();
        res.json({ analyses });
    })
)

router.get(
    "/:id/versions/:versionId/analysis",
    validate(
        z.object({ id: objectIdSchema, versionId: objectIdSchema }),
        "param"
    ),
    asyncHandler(async (req, res) => {
        const resume = await loadOwnedResume(req);
        const version = await loadVersion(resume._id, req.params.versionId);
        const analysis = await Analysis.findOne({
            resumeId: resume._id,
            versionId: version._id,
        })
            .sort({ createdAt: -1 })
            .lean();
        res.json({ analysis: analysis || null });
    })
)

const rewriteBody = z.object({
    analysisId: objectIdSchema,
    rewriteIds: z.array(objectIdSchema).optional(), // omit/empty = apply all
    label: z.string().trim().max(40).optional(),
})

function applyRewritesToText(rawText, rewrites) {
    let result = rawText;
    for (const r of rewrites) {
        if (!r.original || !r.rewritten) continue;
        const idx = result.indexOf(r.original);
        if (idx >= 0) {
            result = result.slice(0, idx) + r.rewritten + result.slice(idx + r.original.length);
        } else {
            result += `\n${r.rewritten}`;
        }
    }
    return result;
}

function patchBulletInSections(sections, rewrites) {
    if (!sections) return null;
    const cloned = JSON.parse(JSON.stringify(sections));
    for (const r of rewrites) {
        if (!r.original || !r.rewritten) continue;
        for (const exp of cloned.experience || []) {
            if (!Array.isArray(exp.bullets)) continue;
            exp.bullets = exp.bullets.map((b) =>
                b === r.original ? r.rewritten : b
            );
        }
    }
    return cloned;
}

function looksEmpty(sections) {
    if (!sections) return true;
    const b = sections.basics || {};
    const hasIdentity = b.name || b.email || b.title;
    const hasBody =
        sections.summary ||
        sections.experience?.length ||
        sections.education?.length ||
        sections.skills?.length;
    return !hasIdentity && !hasBody;
}

router.post(
    "/:id/rewrite",
    validate(idParam, "param"),
    validate(rewriteBody),
    asyncHandler(async (req, res) => {
        const resume = await loadOwnedResume(req);

        const analysis = await Analysis.findOne({
            _id: req.body.analysisId,
            resumeId: resume._id,
        });
        if (!analysis) throw ApiError.notFound("Analysis not found");

        const baseVersion = await loadVersion(resume._id, analysis.versionId);

        const selected = req.body.rewriteIds?.length
            ? analysis.bulletRewrites.filter((r) =>
                req.body.rewriteIds.includes(r._id.toString())
            )
            : analysis.bulletRewrites;

        if (!selected.length) {
            throw ApiError.badRequest("No rewrites selected to apply");
        }

        const newRaw = applyRewritesToText(baseVersion.rawText, selected);

        // Safety net: pre-build a structured copy from the base version with the 
        // chosen bullets swapped in, so V2 never lands with empty sections even if 
        // Geminis re-parse fails.
        const patchedFromBase = patchBulletInSections(
            baseVersion.parsedSections,
            selected
        );
        const reparsed = await parseStructured(newRaw);
        const finalParsed = looksEmpty(reparsed) ? patchedFromBase : reparsed;

        const nextNumber = resume.latestVersionNumber + 1;

        const newVersion = await ResumeVersion.create({
            resumeId: resume._id,
            versionNumber: nextNumber,
            label: req.body.label?.trim() || `V${nextNumber}`,
            rawText: newRaw,
            parsedSections: finalParsed,
            sourceType: "rewrite",
            parentVersionId: baseVersion._id,
        });

        resume.latestVersionNumber = nextNumber;
        resume.currentVersionId = newVersion._id;
        await resume.save();

        res.status(201).json({
            version: newVersion,
            appliedCount: selected.length,
        });
    })
)

const diffQurey = z.object({
    from: objectIdSchema,
    to: objectIdSchema,
    model: z.enum(["words", "lines"]).optional(),
})

router.get(
    "/:id/diff",
    validate(idParam, "params"),
    validate(diffQurey, "query"),
    asyncHandler(async (req, res) => {
        const resume = await loadOwnedResume(req);
        const [fromV, toV] = await Promise.all([
            loadVersion(resume._id, req.query.from),
            loadVersion(resume._id, req.query.to),
        ]);

        const parts = diffText(fromV.rawText, toV.rawText, req.query.model);
        res.json({
            from: { id: fromV._id, label: fromV.label, versionNumber: fromV.versionNumber },
            to: { id: toV._id, label: toV.label, versionNumber: toV.versionNumber },
            parts,
            stats: summarize(parts),
        });
    })
)

module.exports = router;