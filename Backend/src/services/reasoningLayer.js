const { analyzeResume: analyzeWithGemini } = require("./geminiService");
const { analyzeWithLocalModel, checkLocalServerHealth } = require("./providers/localModelProvider");
const { scrapeJobDescription, extractKeywordsFromText } = require("./jobScraperService");
const { anonymizeText, deanonymizeText } = require("./privacyGuard");

/**
 * Compare resume text with scraped job description to compute granular ATS match
 */
function computeJobDescriptionMatch(resumeText, jobDescription) {
  if (!jobDescription || !resumeText) return null;

  const resumeKeywords = extractKeywordsFromText(resumeText);
  const jobKeywords = extractKeywordsFromText(jobDescription);

  const matchedSkills = jobKeywords.filter((kw) => resumeKeywords.includes(kw));
  const missingSkills = jobKeywords.filter((kw) => !resumeKeywords.includes(kw));

  const total = jobKeywords.length || 1;
  const matchPercentage = Math.round((matchedSkills.length / total) * 100);

  let alignmentVerdict = "Moderate Match";
  if (matchPercentage >= 75) alignmentVerdict = "Strong Fit - High ATS Candidate";
  else if (matchPercentage >= 50) alignmentVerdict = "Competitive - Minor Skill Adjustments Recommended";
  else alignmentVerdict = "Significant Keyword Gap - Targeted Optimization Needed";

  return {
    matchPercentage,
    matchedSkills,
    missingSkills,
    jobKeywordsCount: jobKeywords.length,
    resumeKeywordsCount: resumeKeywords.length,
    alignmentVerdict,
  };
}

/**
 * Unified Reasoning Layer Orchestrator
 * Supports real-time web scraping, local privacy execution, and cloud AI
 */
async function processReasoning({
  rawText,
  targetRole,
  jobDescription,
  jobUrl,
  provider = "auto", // "cloud" | "local" | "auto"
  privacyMode = false, // boolean or "redact"
  localModelName,
  localUrl
}) {
  let scrapedJob = null;
  let effectiveJobDesc = jobDescription || "";
  let effectiveTargetRole = targetRole || "";

  // 1. Real-time web scraping if a job URL is provided
  if (jobUrl && typeof jobUrl === "string" && jobUrl.trim().length > 0) {
    try {
      scrapedJob = await scrapeJobDescription(jobUrl.trim());
      effectiveJobDesc = scrapedJob.description;
      if (!effectiveTargetRole && scrapedJob.title) {
        effectiveTargetRole = scrapedJob.title;
      }
    } catch (err) {
      console.warn("Failed to scrape job URL in reasoning layer:", err.message);
    }
  }

  // 2. Compute Job Alignment Metrics
  const jobMatch = computeJobDescriptionMatch(rawText, effectiveJobDesc);

  // 3. Privacy Handling: Anonymization if requested
  let textToAnalyze = rawText;
  let piiMap = null;
  if (privacyMode === true || privacyMode === "redact") {
    const anonymizedResult = anonymizeText(rawText);
    textToAnalyze = anonymizedResult.anonymized;
    piiMap = anonymizedResult.piiMap;
  }

  // 4. Model Selection & Reasoning Execution
  let result;
  const useLocal = provider === "local" || (privacyMode === true && provider !== "cloud");

  if (useLocal) {
    // Local Privacy-Focused Execution
    result = await analyzeWithLocalModel({
      rawText: textToAnalyze,
      targetRole: effectiveTargetRole,
      jobDescription: effectiveJobDesc,
      modelName: localModelName,
      localUrl
    });
  } else {
    // Cloud AI execution (Gemini) with automatic local fallback
    try {
      // Build targeted prompt with job description context if available
      const fullTarget = effectiveJobDesc
        ? `${effectiveTargetRole || "Role specified in job description"}\n\nSPECIFIC JOB REQUIREMENTS:\n${effectiveJobDesc.slice(0, 2500)}`
        : effectiveTargetRole;

      result = await analyzeWithGemini({
        rawText: textToAnalyze,
        targetRole: fullTarget
      });
    } catch (cloudErr) {
      console.warn("Cloud AI execution failed, falling back to Local Reasoning Engine:", cloudErr.message);
      result = await analyzeWithLocalModel({
        rawText: textToAnalyze,
        targetRole: effectiveTargetRole,
        jobDescription: effectiveJobDesc,
        modelName: localModelName,
        localUrl
      });
    }
  }

  // 5. Restore PII if deanonymization is required
  if (piiMap && Object.keys(piiMap).length > 0) {
    if (result.analysis.bulletRewrites) {
      result.analysis.bulletRewrites = result.analysis.bulletRewrites.map((r) => ({
        ...r,
        rewritten: deanonymizeText(r.rewritten, piiMap),
        original: deanonymizeText(r.original, piiMap),
      }));
    }
    if (result.analysis.summary) {
      result.analysis.summary = deanonymizeText(result.analysis.summary, piiMap);
    }
  }

  // 6. Enrich with Job Scraping and Match Results
  if (scrapedJob) {
    result.scrapedJob = {
      title: scrapedJob.title,
      company: scrapedJob.company,
      location: scrapedJob.location,
      salary: scrapedJob.salary,
      sourceUrl: scrapedJob.sourceUrl,
      sourceType: scrapedJob.sourceType,
    };
  }

  if (jobMatch) {
    result.jobMatch = jobMatch;
    // Boost keyword awareness with direct job keywords
    if (jobMatch.missingSkills.length > 0) {
      const mergedMissing = Array.from(new Set([
        ...jobMatch.missingSkills,
        ...(result.analysis.keywordsMissing || [])
      ])).slice(0, 12);
      result.analysis.keywordsMissing = mergedMissing;
    }
    if (jobMatch.matchedSkills.length > 0) {
      const mergedPresent = Array.from(new Set([
        ...jobMatch.matchedSkills,
        ...(result.analysis.keywordsPresent || [])
      ])).slice(0, 15);
      result.analysis.keywordsPresent = mergedPresent;
    }
  }

  return result;
}

module.exports = {
  processReasoning,
  computeJobDescriptionMatch,
  checkLocalServerHealth
};
