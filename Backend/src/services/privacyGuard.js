/**
 * Privacy Guard for Local & Privacy-Focused Execution
 * Handles PII detection, redaction, and local isolation.
 */

// Regex patterns for sensitive candidate data
const PATTERNS = {
  email: /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g,
  phone: /(?:(?:\+?1\s*(?:[.-]\s*)?)?(?:\(\s*([2-9]1[02-9]|[2-9][02-8]1|[2-9][02-8][02-9])\s*\)|([2-9]1[02-9]|[2-9][02-8]1|[2-9][02-8][02-9]))\s*(?:[.-]\s*)?)?([2-9]1[02-9]|[2-9][02-9]1|[2-9][02-9]{2})\s*(?:[.-]\s*)?([0-9]{4})(?:\s*(?:#|x\.?|ext\.?|extension)\s*(\d+))?/gi,
  linkedin: /https?:\/\/(?:www\.)?linkedin\.com\/in\/[a-zA-Z0-9_-]+/gi,
  github: /https?:\/\/(?:www\.)?github\.com\/[a-zA-Z0-9_-]+/gi,
  website: /https?:\/\/(?!linkedin|github)[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}(?:\/[^\s]*)?/gi,
  streetAddress: /\b\d{1,5}\s+(?:[A-Za-z0-9#\s.-]+)\s+(?:Street|St|Avenue|Ave|Road|Rd|Boulevard|Blvd|Drive|Dr|Court|Ct|Lane|Ln|Way)\b/gi,
  zipCode: /\b\d{5}(?:-\d{4})?\b/g
};

/**
 * Anonymize resume text by replacing PII with placeholders
 */
function anonymizeText(text) {
  if (!text || typeof text !== "string") return { anonymized: "", piiMap: {} };

  const piiMap = {};
  let counter = 0;
  let result = text;

  // Mask Emails
  result = result.replace(PATTERNS.email, (match) => {
    const key = `[EMAIL_${++counter}]`;
    piiMap[key] = match;
    return key;
  });

  // Mask Phone numbers
  result = result.replace(PATTERNS.phone, (match) => {
    const cleaned = match.trim();
    if (cleaned.length < 7) return match;
    const key = `[PHONE_${++counter}]`;
    piiMap[key] = match;
    return key;
  });

  // Mask Street Addresses
  result = result.replace(PATTERNS.streetAddress, (match) => {
    const key = `[ADDRESS_${++counter}]`;
    piiMap[key] = match;
    return key;
  });

  // Mask Links
  result = result.replace(PATTERNS.linkedin, (match) => {
    const key = `[LINKEDIN_${++counter}]`;
    piiMap[key] = match;
    return key;
  });

  result = result.replace(PATTERNS.github, (match) => {
    const key = `[GITHUB_${++counter}]`;
    piiMap[key] = match;
    return key;
  });

  return {
    anonymized: result,
    piiMap,
    redactionCount: Object.keys(piiMap).length
  };
}

/**
 * Restore original values from piiMap
 */
function deanonymizeText(text, piiMap) {
  if (!text || !piiMap) return text;
  let restored = text;
  for (const [placeholder, original] of Object.entries(piiMap)) {
    restored = restored.split(placeholder).join(original);
  }
  return restored;
}

module.exports = {
  anonymizeText,
  deanonymizeText
};
