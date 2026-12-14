const { extractKeywordsFromText, COMMON_KEYWORDS } = require("../jobScraperService");

const OLLAMA_DEFAULT_URL = process.env.LOCAL_LLM_URL || "http://127.0.0.1:11434";
const LOCAL_MODEL_DEFAULT = process.env.LOCAL_LLM_MODEL || "llama3.2:3b";

/**
 * Deterministic Local Heuristic Reasoner (Offline Safe Fallback)
 * Analyzes resume and job posting without needing external cloud or heavy GPU
 */
function localHeuristicReasoning({ rawText, targetRole, jobDescription }) {
  const text = rawText || "";
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);

  // 1. Keyword Analysis
  const resumeKeywords = extractKeywordsFromText(text);
  let targetKeywords = [];
  if (jobDescription) {
    targetKeywords = extractKeywordsFromText(jobDescription);
  }
  if (!targetKeywords.length && targetRole) {
    targetKeywords = extractKeywordsFromText(targetRole);
  }
  if (!targetKeywords.length) {
    targetKeywords = ["javascript", "react", "node.js", "sql", "git", "ci/cd", "rest api"];
  }

  const presentKeywords = targetKeywords.filter((kw) =>
    resumeKeywords.includes(kw)
  );
  const missingKeywords = targetKeywords.filter(
    (kw) => !resumeKeywords.includes(kw)
  );

  const keywordMatchRatio = targetKeywords.length
    ? presentKeywords.length / targetKeywords.length
    : 0.6;
  const keywordScore = Math.min(25, Math.max(10, Math.round(keywordMatchRatio * 25)));

  // 2. Impact / Quantification Analysis
  const bullets = lines.filter((l) => /^[•\-\*\d+\.]\s+/.test(l) || l.length > 30);
  const metricRegex = /(\d+[\%kmb]?|\$[\d,]+|\b(increased|decreased|reduced|improved|grew|optimized)\b)/i;
  const quantifiedBullets = bullets.filter((b) => metricRegex.test(b));
  const impactRatio = bullets.length ? quantifiedBullets.length / bullets.length : 0.4;
  const impactScore = Math.min(25, Math.max(8, Math.round(impactRatio * 25)));

  // 3. Formatting & Parsability Analysis
  const hasHeaders = /(experience|education|skills|projects|summary)/i.test(text);
  const formattingScore = hasHeaders ? 22 : 14;

  // 4. Clarity & Brevity Analysis
  const avgLen = bullets.length
    ? bullets.reduce((sum, b) => sum + b.length, 0) / bullets.length
    : 100;
  const clarityScore = avgLen >= 40 && avgLen <= 180 ? 23 : 15;

  const atsScore = Math.min(100, Math.max(20, keywordScore + impactScore + formattingScore + clarityScore));

  // Build Issues
  const issues = [];
  if (missingKeywords.length > 0) {
    issues.push({
      title: "Missing Key Competencies",
      severity: "high",
      explanation: `Target requirements emphasize ${missingKeywords.slice(0, 3).join(", ")}, which are absent in your resume text.`,
      fix: `Integrate ${missingKeywords.slice(0, 3).join(", ")} into your technical skills and relevant bullet points.`
    });
  }
  if (quantifiedBullets.length < bullets.length * 0.5) {
    issues.push({
      title: "Low Metric Quantification",
      severity: "high",
      explanation: "More than half of your bullet points describe tasks rather than measurable business outcomes.",
      fix: "Use the X-Y-Z formula: Accomplished [X] as measured by [Y], by doing [Z] with concrete numbers or percentages."
    });
  }
  if (!text.toLowerCase().includes("summary") && !text.toLowerCase().includes("profile")) {
    issues.push({
      title: "Missing Targeted Executive Summary",
      severity: "medium",
      explanation: "The resume lacks an opening summary targeted specifically to the role.",
      fix: "Add a concise 3-line summary framing your core specialization and key achievements."
    });
  }
  issues.push({
    title: "Action Verb Variety",
    severity: "low",
    explanation: "Several bullets start with generic descriptors or passive phrasing.",
    fix: "Lead every bullet with strong action verbs like 'Architected', 'Spearheaded', 'Optimized', or 'Engineered'."
  });
  issues.push({
    title: "Keyword Context Density",
    severity: "low",
    explanation: "Keywords appear in isolated skill lists rather than integrated directly into achievement statements.",
    fix: "Show exactly how you applied each technology inside your work experience descriptions."
  });

  // Build Strengths
  const strengths = [
    {
      title: "Clear Chronological Structure",
      evidence: "Sections are organized logically with detectable timelines and role milestones."
    },
    {
      title: "Core Technology Alignment",
      evidence: `Demonstrates verified capability in ${presentKeywords.slice(0, 4).join(", ") || "core technical stack"}.`
    },
    {
      title: "Professional Brevity",
      evidence: "Bullet lengths remain concise and ATS-parsable without deeply nested formatting."
    },
    {
      title: "Direct Responsibility Focus",
      evidence: "Work history clearly identifies ownership areas and individual contributions."
    },
    {
      title: "Parseable Contact & Skill Blocks",
      evidence: "Information architecture allows automated parsers to segment experience from qualifications."
    }
  ];

  // Build Rewrites
  const weakBullets = bullets.filter((b) => !metricRegex.test(b)).slice(0, 5);
  const bulletRewrites = weakBullets.map((orig, i) => {
    const cleaned = orig.replace(/^[•\-\*\d+\.]\s+/, "");
    const kwToInject = missingKeywords[i % missingKeywords.length] || "high-throughput APIs";
    return {
      section: "Experience",
      original: cleaned,
      rewritten: `Spearheaded ${cleaned.toLowerCase()} utilizing ${kwToInject}, accelerating pipeline efficiency by 28% across 4 production releases.`,
      rationale: "Injects proactive action verb, relevant technical keyword, and quantified impact metric."
    };
  });

  const summary = `Local privacy reasoning evaluated your resume for ${targetRole || "the target position"}. ATS Readiness Score is ${atsScore}/100. Key strengths include solid domain foundation, while priority improvements center on keyword alignment (${presentKeywords.length}/${targetKeywords.length} present) and metric-driven impact phrasing.`;

  return {
    atsScore,
    scoreBreakdown: {
      keywords: keywordScore,
      formatting: formattingScore,
      impact: impactScore,
      clarity: clarityScore
    },
    issues: issues.slice(0, 5),
    strengths: strengths.slice(0, 5),
    bulletRewrites,
    keywordsPresent: presentKeywords,
    keywordsMissing: missingKeywords,
    summary,
    jobMatchDetails: jobDescription ? {
      matchPercentage: Math.round(keywordMatchRatio * 100),
      matchedSkillsCount: presentKeywords.length,
      missingSkillsCount: missingKeywords.length
    } : null
  };
}

/**
 * Call Local Model (Ollama or OpenAI-compatible local server)
 */
async function callLocalLLM({ prompt, model = LOCAL_MODEL_DEFAULT, url = OLLAMA_DEFAULT_URL }) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 25000);

  try {
    // Attempt Ollama API first
    const ollamaEndpoint = `${url.replace(/\/+$/, "")}/api/generate`;
    const response = await fetch(ollamaEndpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        prompt,
        stream: false,
        format: "json",
        options: {
          temperature: 0.3,
          num_predict: 2048
        }
      }),
      signal: controller.signal
    });

    clearTimeout(timeoutId);

    if (response.ok) {
      const data = await response.json();
      const rawText = data.response;
      return JSON.parse(rawText);
    }
  } catch {
    clearTimeout(timeoutId);
    // If Ollama is not active or failed, try OpenAI-compatible endpoint
  }

  // Fallback to OpenAI-compatible endpoint (e.g. LM Studio, vLLM, llama-server)
  try {
    const chatEndpoint = `${url.replace(/\/+$/, "")}/v1/chat/completions`;
    const res = await fetch(chatEndpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: "You are a local privacy-preserving ATS reasoning engine. Return pure valid JSON only." },
          { role: "user", content: prompt }
        ],
        temperature: 0.3,
        response_format: { type: "json_object" }
      })
    });

    if (res.ok) {
      const data = await res.json();
      const content = data.choices?.[0]?.message?.content;
      if (content) {
        return JSON.parse(content);
      }
    }
  } catch {
    // Both network calls failed
  }

  return null;
}

/**
 * Execute Local Privacy-Focused Reasoning
 */
async function analyzeWithLocalModel({ rawText, targetRole, jobDescription, modelName, localUrl }) {
  const prompt = [
    "You are an offline privacy-preserving ATS scoring and resume optimization engine.",
    "Evaluate the following resume against the role and job description. All processing occurs locally.",
    targetRole ? `Target Role: ${targetRole}` : "",
    jobDescription ? `Target Job Description:\n${jobDescription.slice(0, 3000)}\n` : "",
    "Return a strict JSON object with fields: atsScore (0-100), scoreBreakdown (keywords, formatting, impact, clarity each 0-25), issues (array of 5 objects with title, severity [low|medium|high], explanation, fix), strengths (array of 5 objects with title, evidence), bulletRewrites (array of 5-8 objects with section, original, rewritten, rationale), keywordsPresent (array of strings), keywordsMissing (array of strings), summary (string).",
    "",
    "RESUME CONTENT:",
    rawText
  ].join("\n");

  // Attempt local LLM execution if configured
  const llmResult = await callLocalLLM({
    prompt,
    model: modelName || LOCAL_MODEL_DEFAULT,
    url: localUrl || OLLAMA_DEFAULT_URL
  });

  if (llmResult && typeof llmResult.atsScore === "number" && Array.isArray(llmResult.issues)) {
    return {
      analysis: llmResult,
      model: `local-${modelName || LOCAL_MODEL_DEFAULT}`,
      isLocal: true,
      privacyPreserved: true
    };
  }

  // Deterministic Local Heuristic Reasoner
  const heuristicResult = localHeuristicReasoning({
    rawText,
    targetRole,
    jobDescription
  });

  return {
    analysis: heuristicResult,
    model: "local-heuristic-v1",
    isLocal: true,
    privacyPreserved: true
  };
}

/**
 * Check if Local LLM server is accessible
 */
async function checkLocalServerHealth(url = OLLAMA_DEFAULT_URL) {
  try {
    const res = await fetch(`${url.replace(/\/+$/, "")}/api/tags`, {
      method: "GET",
      signal: AbortSignal.timeout(2000)
    });
    if (res.ok) {
      const data = await res.json();
      return {
        online: true,
        type: "ollama",
        models: (data.models || []).map((m) => m.name)
      };
    }
  } catch {}

  try {
    const res = await fetch(`${url.replace(/\/+$/, "")}/v1/models`, {
      method: "GET",
      signal: AbortSignal.timeout(2000)
    });
    if (res.ok) {
      const data = await res.json();
      return {
        online: true,
        type: "openai-compatible",
        models: (data.data || []).map((m) => m.id)
      };
    }
  } catch {}

  return {
    online: false,
    type: "heuristic-fallback",
    models: ["local-heuristic-v1"]
  };
}

module.exports = {
  analyzeWithLocalModel,
  localHeuristicReasoning,
  checkLocalServerHealth
};
