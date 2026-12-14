const cheerio = require("cheerio");
const ApiError = require("../utils/ApiError");

/**
 * Common technical and professional keywords to detect in job descriptions
 */
const COMMON_KEYWORDS = [
  "javascript", "typescript", "react", "next.js", "vue", "angular", "node.js",
  "express", "python", "fastapi", "django", "flask", "java", "spring boot",
  "c++", "c#", ".net", "golang", "rust", "ruby", "rails", "php", "laravel",
  "sql", "postgresql", "mysql", "mongodb", "redis", "elasticsearch", "cassandra",
  "aws", "azure", "gcp", "docker", "kubernetes", "terraform", "ansible", "ci/cd",
  "github actions", "microservices", "graphql", "rest api", "grpc", "kafka",
  "rabbitmq", "machine learning", "deep learning", "nlp", "llm", "rag",
  "pytorch", "tensorflow", "scikit-learn", "data engineering", "spark", "hadoop",
  "snowflake", "databricks", "dbt", "tableau", "power bi", "agile", "scrum",
  "tdd", "unit testing", "cypress", "playwright", "jest", "system design",
  "security", "devops", "cloud computing", "serverless", "linux", "distributed systems"
];

/**
 * Standard browser headers to ensure successful scraping
 */
const BROWSER_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  "Accept":
    "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8",
  "Accept-Language": "en-US,en;q=0.9",
  "Cache-Control": "no-cache",
  "Pragma": "no-cache",
  "Sec-Ch-Ua": '"Chromium";v="124", "Google Chrome";v="124", "Not-A.Brand";v="99"',
  "Sec-Ch-Ua-Mobile": "?0",
  "Sec-Ch-Ua-Platform": '"Windows"',
  "Sec-Fetch-Dest": "document",
  "Sec-Fetch-Mode": "navigate",
  "Sec-Fetch-Site": "none",
  "Sec-Fetch-User": "?1",
  "Upgrade-Insecure-Requests": "1"
};

/**
 * Clean HTML to readable plain text while preserving structure
 */
function cleanHtml(html, $) {
  if (!html) return "";
  const clone = $(`<div>${html}</div>`);
  // Remove non-content elements
  clone.find("script, style, noscript, svg, nav, footer, header, button, iframe, input").remove();
  
  // Format linebreaks for list items and paragraphs
  clone.find("li").each((_, el) => {
    $(el).prepend("• ").append("\n");
  });
  clone.find("p, div, h1, h2, h3, h4, h5, h6, br").each((_, el) => {
    $(el).append("\n");
  });

  return clone.text()
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n\s*\n+/g, "\n\n")
    .trim();
}

/**
 * Extract technical & domain keywords from text
 */
function extractKeywordsFromText(text) {
  if (!text) return [];
  const lower = text.toLowerCase();
  const matched = new Set();

  for (const kw of COMMON_KEYWORDS) {
    const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(`\\b${escaped}\\b`, "i");
    if (regex.test(lower)) {
      matched.add(kw);
    }
  }

  return Array.from(matched);
}

/**
 * Extract bullet requirements and responsibilities
 */
function extractKeySections(text) {
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  const bullets = lines
    .filter((l) => /^[•\-\*\d+\.]\s+/.test(l) && l.length > 20)
    .map((l) => l.replace(/^[•\-\*\d+\.]\s+/, "").trim());

  return bullets.slice(0, 15);
}

/**
 * Extract JSON-LD JobPosting schema if available
 */
function extractJsonLd($, url) {
  let result = null;

  $('script[type="application/ld+json"]').each((_, el) => {
    try {
      const content = $(el).html();
      if (!content) return;
      const data = JSON.parse(content);
      
      const checkItem = (item) => {
        if (item && (item["@type"] === "JobPosting" || item["@type"]?.includes?.("JobPosting"))) {
          result = item;
        }
      };

      if (Array.isArray(data)) {
        data.forEach(checkItem);
      } else if (data["@graph"] && Array.isArray(data["@graph"])) {
        data["@graph"].forEach(checkItem);
      } else {
        checkItem(data);
      }
    } catch {
      // Ignore JSON parse errors in inline script tags
    }
  });

  if (!result) return null;

  const title = result.title || "";
  const company =
    result.hiringOrganization?.name ||
    result.hiringOrganization ||
    "";
  
  let location = "";
  if (result.jobLocation) {
    if (typeof result.jobLocation === "string") {
      location = result.jobLocation;
    } else if (result.jobLocation.address) {
      const addr = result.jobLocation.address;
      location = [addr.addressLocality, addr.addressRegion, addr.addressCountry]
        .filter(Boolean)
        .join(", ");
    }
  }
  if (result.jobLocationType === "TELECOMMUTE" || result.applicantLocationRequirements) {
    location = location ? `${location} (Remote)` : "Remote";
  }

  let salary = "";
  if (result.baseSalary) {
    const val = result.baseSalary.value || result.baseSalary;
    if (val.minValue && val.maxValue) {
      salary = `${result.baseSalary.currency || "$"} ${val.minValue} - ${val.maxValue} ${val.unitText || ""}`.trim();
    } else if (val.value) {
      salary = `${result.baseSalary.currency || "$"} ${val.value} ${val.unitText || ""}`.trim();
    }
  }

  const rawDescription = result.description || "";
  const cleanDescription = cleanHtml(rawDescription, $);

  return {
    title: String(title).trim(),
    company: String(company).trim(),
    location: String(location).trim(),
    employmentType: String(result.employmentType || "").trim(),
    salary: String(salary).trim(),
    description: cleanDescription,
    sourceUrl: url,
    sourceType: "json-ld"
  };
}

/**
 * Site-specific parsing for popular job portals
 */
function extractPlatformSpecific($, url) {
  const parsedUrl = new URL(url);
  const host = parsedUrl.hostname.toLowerCase();

  // LinkedIn Jobs
  if (host.includes("linkedin.com")) {
    const title =
      $(".top-card-layout__title, .job-details-jobs-unified-top-card__job-title, h1")
        .first()
        .text()
        .trim();
    const company =
      $(".topcard__flavor, .job-details-jobs-unified-top-card__company-name, .topcard__org-name-link")
        .first()
        .text()
        .trim();
    const location =
      $(".topcard__flavor--bullet, .job-details-jobs-unified-top-card__bullet")
        .first()
        .text()
        .trim();
    const descEl = $(
      ".show-more-less-html__markup, .jobs-description-content__text, .jobs-box__html-content, .description__text"
    ).first();
    const description = cleanHtml(descEl.html() || descEl.text(), $);

    if (title || description) {
      return { title, company, location, description, sourceUrl: url, sourceType: "linkedin" };
    }
  }

  // Greenhouse.io
  if (host.includes("greenhouse.io")) {
    const title = $(".app-title, h1.section__header").first().text().trim();
    const company = $(".company-name").first().text().trim() || parsedUrl.pathname.split("/")[1];
    const location = $(".location").first().text().trim();
    const descEl = $("#content, .content, #main-content").first();
    const description = cleanHtml(descEl.html(), $);

    if (title || description) {
      return { title, company, location, description, sourceUrl: url, sourceType: "greenhouse" };
    }
  }

  // Lever.co
  if (host.includes("lever.co")) {
    const title = $(".posting-headline h2, h2").first().text().trim();
    const company = parsedUrl.pathname.split("/")[1] || "";
    const location = $(".posting-categories .location").first().text().trim();
    const descEl = $(".section-wrapper, .posting-description").first();
    const description = cleanHtml(descEl.html(), $);

    if (title || description) {
      return { title, company, location, description, sourceUrl: url, sourceType: "lever" };
    }
  }

  // Indeed
  if (host.includes("indeed.com")) {
    const title = $('[data-testid="jobsearch-JobInfoHeader-title"], h1.jobsearch-JobInfoHeader-title')
      .first()
      .text()
      .trim();
    const company = $('[data-testid="inlineHeader-companyName"]').first().text().trim();
    const location = $('[data-testid="inlineHeader-companyLocation"]').first().text().trim();
    const descEl = $("#jobDescriptionText, .jobsearch-jobDescriptionText").first();
    const description = cleanHtml(descEl.html() || descEl.text(), $);

    if (title || description) {
      return { title, company, location, description, sourceUrl: url, sourceType: "indeed" };
    }
  }

  return null;
}

/**
 * Generic Fallback HTML Scraping
 */
function extractGeneric($, url) {
  // Try meta OpenGraph tags first
  const ogTitle = $('meta[property="og:title"]').attr("content") || $("title").text().trim();
  const ogSiteName = $('meta[property="og:site_name"]').attr("content") || "";
  const ogDesc = $('meta[property="og:description"]').attr("content") || "";

  // Title extraction
  const title =
    $('h1, [class*="job-title"], [class*="jobTitle"], [id*="job-title"]').first().text().trim() ||
    ogTitle.split(/[-|–]/)[0].trim() ||
    "Job Opportunity";

  // Company extraction
  const company =
    ogSiteName ||
    $('[class*="company"], [class*="employer"], [class*="organization"]').first().text().trim() ||
    "";

  // Location
  const location =
    $('[class*="location"], [class*="address"]').first().text().trim() || "";

  // Main description container candidates
  const candidates = [
    'main',
    'article',
    '[class*="job-description"]',
    '[class*="jobDescription"]',
    '[id*="job-description"]',
    '[class*="description"]',
    '[class*="posting"]',
    '.content',
    '#content'
  ];

  let bestEl = null;
  let maxLen = 0;

  for (const selector of candidates) {
    $(selector).each((_, el) => {
      const text = $(el).text().trim();
      if (text.length > maxLen) {
        maxLen = text.length;
        bestEl = $(el);
      }
    });
    if (maxLen > 300) break;
  }

  let description = "";
  if (bestEl && maxLen > 150) {
    description = cleanHtml(bestEl.html() || bestEl.text(), $);
  } else {
    // Fallback to body text with scripts/styles stripped
    description = cleanHtml($("body").html(), $);
  }

  if (!description && ogDesc) {
    description = ogDesc;
  }

  return {
    title,
    company,
    location,
    description: description.slice(0, 15000), // Cap at 15k chars to avoid huge payload
    sourceUrl: url,
    sourceType: "generic"
  };
}

/**
 * Main Web Scraper Function for Real-Time Job Postings
 */
async function scrapeJobDescription(url) {
  if (!url || typeof url !== "string") {
    throw ApiError.badRequest("Valid job URL is required");
  }

  let targetUrl = url.trim();
  if (!/^https?:\/\//i.test(targetUrl)) {
    targetUrl = `https://${targetUrl}`;
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(targetUrl);
  } catch {
    throw ApiError.badRequest("Invalid URL structure");
  }

  // Fetch the page with timeout
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 12000);

  let html = "";
  try {
    const res = await fetch(targetUrl, {
      method: "GET",
      headers: BROWSER_HEADERS,
      signal: controller.signal,
      redirect: "follow",
    });

    clearTimeout(timeoutId);

    if (!res.ok) {
      throw new Error(`Failed to load page. HTTP status ${res.status} (${res.statusText})`);
    }

    html = await res.text();
  } catch (err) {
    clearTimeout(timeoutId);
    if (err.name === "AbortError") {
      throw ApiError.badRequest("Request timed out while scraping job description (over 12 seconds).");
    }
    throw ApiError.badRequest(`Could not scrape job URL: ${err.message}`);
  }

  if (!html || html.length < 50) {
    throw ApiError.badRequest("The target page returned empty or inaccessible content.");
  }

  const $ = cheerio.load(html);

  // Strategy 1: JSON-LD Schema
  let extracted = extractJsonLd($, targetUrl);

  // Strategy 2: Platform-specific selectors
  if (!extracted || !extracted.description || extracted.description.length < 100) {
    const platformData = extractPlatformSpecific($, targetUrl);
    if (platformData && platformData.description && platformData.description.length > 100) {
      extracted = platformData;
    }
  }

  // Strategy 3: Generic DOM parsing
  if (!extracted || !extracted.description || extracted.description.length < 100) {
    extracted = extractGeneric($, targetUrl);
  }

  // Post-processing & Enrichment
  const cleanedDesc = extracted.description.trim();
  const keywordsDetected = extractKeywordsFromText(cleanedDesc);
  const keyRequirements = extractKeySections(cleanedDesc);

  return {
    title: extracted.title || "Job Opportunity",
    company: extracted.company || parsedUrl.hostname.replace(/^www\./, "").split(".")[0],
    location: extracted.location || "Not specified",
    salary: extracted.salary || "Not specified",
    employmentType: extracted.employmentType || "Full-time",
    description: cleanedDesc,
    keyRequirements,
    keywordsDetected,
    sourceUrl: targetUrl,
    sourceType: extracted.sourceType || "web",
    scrapedAt: new Date().toISOString()
  };
}

module.exports = {
  scrapeJobDescription,
  extractKeywordsFromText,
  COMMON_KEYWORDS
};
