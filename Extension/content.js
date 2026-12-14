/**
 * PolyMorph ATS - Browser Content Script
 * Extracts real-time job description details and monitors job application submissions
 */

(function () {
  "use strict";

  // Prevent multiple injections
  if (window.__POLYMORPH_INJECTED__) return;
  window.__POLYMORPH_INJECTED__ = true;

  function cleanText(text) {
    if (!text) return "";
    return text.replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n\n").trim();
  }

  /**
   * Scrape active job details from current DOM
   */
  function extractJobDetails() {
    const url = window.location.href;
    const host = window.location.hostname.toLowerCase();

    let title = "";
    let company = "";
    let location = "";
    let salary = "";
    let description = "";

    // 1. LinkedIn Jobs
    if (host.includes("linkedin.com")) {
      title =
        document.querySelector(".top-card-layout__title, .job-details-jobs-unified-top-card__job-title, h1")
          ?.innerText || "";
      company =
        document.querySelector(
          ".topcard__flavor, .job-details-jobs-unified-top-card__company-name, .topcard__org-name-link, .jobs-unified-top-card__company-name"
        )?.innerText || "";
      location =
        document.querySelector(
          ".topcard__flavor--bullet, .job-details-jobs-unified-top-card__bullet, .jobs-unified-top-card__bullet"
        )?.innerText || "";
      const descEl = document.querySelector(
        ".show-more-less-html__markup, .jobs-description-content__text, .jobs-box__html-content, .description__text"
      );
      description = descEl?.innerText || "";
    }

    // 2. Indeed
    else if (host.includes("indeed.com")) {
      title =
        document.querySelector('[data-testid="jobsearch-JobInfoHeader-title"], h1.jobsearch-JobInfoHeader-title')
          ?.innerText || "";
      company =
        document.querySelector('[data-testid="inlineHeader-companyName"]')?.innerText || "";
      location =
        document.querySelector('[data-testid="inlineHeader-companyLocation"]')?.innerText || "";
      salary =
        document.querySelector('#salaryInfoAndJobType, [data-testid="attribute_snippets_test_id"]')
          ?.innerText || "";
      const descEl = document.querySelector("#jobDescriptionText, .jobsearch-jobDescriptionText");
      description = descEl?.innerText || "";
    }

    // 3. Greenhouse.io
    else if (host.includes("greenhouse.io")) {
      title = document.querySelector(".app-title, h1.section__header, h1")?.innerText || "";
      company =
        document.querySelector(".company-name")?.innerText ||
        window.location.pathname.split("/")[1] || "";
      location = document.querySelector(".location")?.innerText || "";
      const descEl = document.querySelector("#content, .content, #main-content");
      description = descEl?.innerText || "";
    }

    // 4. Lever.co
    else if (host.includes("lever.co")) {
      title = document.querySelector(".posting-headline h2, h2")?.innerText || "";
      company = window.location.pathname.split("/")[1] || "";
      location = document.querySelector(".posting-categories .location")?.innerText || "";
      const descEl = document.querySelector(".section-wrapper, .posting-description");
      description = descEl?.innerText || "";
    }

    // 5. Workday / Generic
    else {
      title =
        document.querySelector('h1, [class*="job-title"], [data-automation-id="jobPostingHeader"]')
          ?.innerText || document.title.split(/[-|–]/)[0];
      company =
        document.querySelector('[class*="company"], [class*="employer"], [data-automation-id="companyName"]')
          ?.innerText || "";
      location =
        document.querySelector('[class*="location"], [data-automation-id="jobLocation"]')
          ?.innerText || "";
      
      const descCandidates = [
        document.querySelector('[data-automation-id="jobPostingDescription"]'),
        document.querySelector('[class*="job-description"]'),
        document.querySelector('[id*="job-description"]'),
        document.querySelector('article'),
        document.querySelector('main'),
      ];

      for (const el of descCandidates) {
        if (el && el.innerText.length > 200) {
          description = el.innerText;
          break;
        }
      }

      if (!description) {
        description = document.body?.innerText?.slice(0, 10000) || "";
      }
    }

    return {
      jobTitle: cleanText(title),
      company: cleanText(company),
      location: cleanText(location),
      salary: cleanText(salary),
      jobDescription: cleanText(description),
      jobUrl: url,
      extractedAt: new Date().toISOString()
    };
  }

  // Listen for messages from extension popup or background worker
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.type === "GET_PAGE_JOB") {
      const jobData = extractJobDetails();
      sendResponse({ success: true, data: jobData });
    } else if (message.type === "SHOW_TOAST") {
      showToast(message.text);
      sendResponse({ success: true });
    }
    return true;
  });

  /**
   * Floating toast notification inside page
   */
  function showToast(message) {
    const existing = document.getElementById("polymorph-notification-toast");
    if (existing) existing.remove();

    const toast = document.createElement("div");
    toast.id = "polymorph-notification-toast";
    toast.textContent = message;
    document.body.appendChild(toast);

    setTimeout(() => {
      toast.style.transition = "opacity 0.4s ease-out";
      toast.style.opacity = "0";
      setTimeout(() => toast.remove(), 400);
    }, 3500);
  }

  /**
   * In-Page Quick Action Widget
   */
  function injectFloatingWidget() {
    const job = extractJobDetails();
    if (!job.jobTitle || !job.jobDescription || job.jobDescription.length < 100) return;

    if (document.getElementById("polymorph-floating-widget")) return;

    const widget = document.createElement("div");
    widget.id = "polymorph-floating-widget";
    widget.innerHTML = `
      <div class="pm-logo">P</div>
      <div class="pm-text">PolyMorph ATS</div>
      <button class="pm-btn" id="pm-quick-track-btn">Track Job</button>
    `;

    document.body.appendChild(widget);

    document.getElementById("pm-quick-track-btn").addEventListener("click", (e) => {
      e.stopPropagation();
      chrome.runtime.sendMessage(
        { type: "QUICK_TRACK_JOB", jobData: job },
        (response) => {
          if (response?.success) {
            showToast(`Tracked application: ${job.company} - ${job.jobTitle}`);
          } else {
            showToast("Open PolyMorph extension to log in and track.");
          }
        }
      );
    });

    widget.addEventListener("click", () => {
      chrome.runtime.sendMessage({ type: "OPEN_POPUP" });
    });
  }

  /**
   * Monitor "Apply" button clicks for automated application tracking
   */
  function attachApplyListeners() {
    const applyKeywords = ["apply", "submit application", "easy apply", "submit resume"];

    document.addEventListener("click", (e) => {
      const target = e.target;
      const text = (target.innerText || target.value || target.getAttribute("aria-label") || "").toLowerCase().trim();

      const isApplyButton = applyKeywords.some((kw) => text === kw || text.includes(kw));
      if (isApplyButton) {
        const job = extractJobDetails();
        if (job.jobTitle && (job.company || job.jobDescription)) {
          chrome.runtime.sendMessage({
            type: "DETECTED_APPLICATION_SUBMIT",
            jobData: { ...job, status: "applied" }
          });
          showToast(`PolyMorph: Detected application for ${job.company || job.jobTitle}!`);
        }
      }
    }, true);
  }

  // Initial trigger after DOM loads
  setTimeout(() => {
    injectFloatingWidget();
    attachApplyListeners();
  }, 1200);

})();
