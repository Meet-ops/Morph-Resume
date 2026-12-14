/**
 * PolyMorph ATS Extension - Popup Controller
 */

document.addEventListener("DOMContentLoaded", async () => {
  // DOM Elements
  const connectionBadge = document.getElementById("connection-badge");
  const tabBtns = document.querySelectorAll(".tab-btn");
  const tabContents = document.querySelectorAll(".tab-content");

  const jobLoading = document.getElementById("job-loading");
  const jobInfo = document.getElementById("job-info");
  const jobTitleEl = document.getElementById("job-title");
  const jobCompanyEl = document.getElementById("job-company");
  const jobSalaryEl = document.getElementById("job-salary");
  const jobSourceEl = document.getElementById("job-source");

  const resumeSelect = document.getElementById("resume-select");
  const appStatusSelect = document.getElementById("app-status-select");
  const btnMatch = document.getElementById("btn-match");
  const btnTrack = document.getElementById("btn-track");

  const matchCard = document.getElementById("match-result-card");
  const matchScoreText = document.getElementById("match-score-text");
  const matchVerdict = document.getElementById("match-verdict");
  const matchedSkillsChips = document.getElementById("matched-skills-chips");
  const missingSkillsChips = document.getElementById("missing-skills-chips");

  const recentAppsList = document.getElementById("recent-apps-list");
  const btnRefreshApps = document.getElementById("btn-refresh-apps");
  const btnOpenDashboard = document.getElementById("btn-open-dashboard");

  const inputApiUrl = document.getElementById("input-api-url");
  const inputAuthToken = document.getElementById("input-auth-token");
  const btnSaveSettings = document.getElementById("btn-save-settings");
  const togglePrivacy = document.getElementById("toggle-privacy");

  const loginEmail = document.getElementById("login-email");
  const loginPassword = document.getElementById("login-password");
  const btnPopupLogin = document.getElementById("btn-popup-login");
  const toastMessage = document.getElementById("toast-message");

  let currentJobData = null;
  let userResumes = [];

  // Show Toast
  function showToast(text, duration = 3000) {
    toastMessage.textContent = text;
    toastMessage.classList.remove("hidden");
    setTimeout(() => {
      toastMessage.classList.add("hidden");
    }, duration);
  }

  // Tab Switching
  tabBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const tabId = btn.getAttribute("data-tab");
      tabBtns.forEach((b) => b.classList.remove("active"));
      tabContents.forEach((c) => c.classList.remove("active"));
      btn.classList.add("active");
      document.getElementById(tabId)?.classList.add("active");

      if (tabId === "tab-apps") loadRecentApplications();
    });
  });

  // Call API Helper
  async function apiRequest(endpoint, method = "GET", body = null) {
    return new Promise((resolve, reject) => {
      chrome.runtime.sendMessage(
        { type: "CALL_API", endpoint, method, body },
        (res) => {
          if (res?.success) resolve(res.data);
          else reject(new Error(res?.error || "Request failed"));
        }
      );
    });
  }

  // Load Settings
  const settings = await chrome.storage.local.get(["apiUrl", "token", "privacyMode"]);
  if (settings.apiUrl) inputApiUrl.value = settings.apiUrl;
  if (settings.token) inputAuthToken.value = settings.token;
  if (typeof settings.privacyMode === "boolean") togglePrivacy.checked = settings.privacyMode;

  // Check Connection
  async function checkConnection() {
    try {
      const me = await apiRequest("auth/me");
      connectionBadge.className = "status-indicator connected";
      connectionBadge.querySelector(".text").textContent = me.user?.name || "Connected";
      return true;
    } catch {
      connectionBadge.className = "status-indicator error";
      connectionBadge.querySelector(".text").textContent = "Not Logged In";
      return false;
    }
  }

  // Load User Resumes
  async function loadResumes() {
    try {
      const data = await apiRequest("resumes");
      userResumes = data.resumes || [];
      resumeSelect.innerHTML = "";

      if (!userResumes.length) {
        resumeSelect.innerHTML = '<option value="">No resumes found. Upload on PolyMorph.</option>';
        return;
      }

      userResumes.forEach((r, idx) => {
        const opt = document.createElement("option");
        opt.value = r._id;
        opt.textContent = `${r.title} (V${r.latestVersionNumber || 1})`;
        if (idx === 0) opt.selected = true;
        resumeSelect.appendChild(opt);
      });
    } catch {
      resumeSelect.innerHTML = '<option value="">Login to load your resumes</option>';
    }
  }

  // Detect Active Page Job Details
  async function detectJobFromActiveTab() {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) {
      jobLoading.textContent = "Could not access current tab.";
      return;
    }

    chrome.tabs.sendMessage(tab.id, { type: "GET_PAGE_JOB" }, (res) => {
      if (chrome.runtime.lastError || !res?.data?.jobTitle) {
        // Fallback: try using URL
        if (tab.url && (tab.url.includes("job") || tab.url.includes("career") || tab.url.includes("linkedin.com"))) {
          currentJobData = {
            jobTitle: tab.title.split(/[-|–]/)[0].trim(),
            company: "Web Job",
            jobUrl: tab.url,
            jobDescription: "Detected from active tab URL.",
          };
          renderJobInfo(currentJobData);
        } else {
          jobLoading.textContent = "No job description detected on this page. Navigate to LinkedIn, Indeed, or Greenhouse.";
        }
        return;
      }

      currentJobData = res.data;
      renderJobInfo(currentJobData);
    });
  }

  function renderJobInfo(job) {
    jobLoading.classList.add("hidden");
    jobInfo.classList.remove("hidden");

    jobTitleEl.textContent = job.jobTitle || "Job Opportunity";
    jobCompanyEl.textContent = `${job.company || "Company"} ${job.location ? "· " + job.location : ""}`;

    if (job.salary) {
      jobSalaryEl.textContent = job.salary;
      jobSalaryEl.classList.remove("hidden");
    } else {
      jobSalaryEl.classList.add("hidden");
    }

    if (job.jobUrl) {
      try {
        const u = new URL(job.jobUrl);
        jobSourceEl.textContent = u.hostname.replace("www.", "");
      } catch {}
    }
  }

  // Run ATS Match Action
  btnMatch.addEventListener("click", async () => {
    if (!currentJobData) {
      showToast("No job detected on page to match.");
      return;
    }

    const resumeId = resumeSelect.value;
    if (!resumeId) {
      showToast("Please select a resume or log in.");
      return;
    }

    btnMatch.disabled = true;
    btnMatch.textContent = "Matching...";

    try {
      const matchResult = await apiRequest("jobs/match", "POST", {
        resumeId,
        jobUrl: currentJobData.jobUrl,
        jobDescription: currentJobData.jobDescription,
        targetRole: currentJobData.jobTitle,
        privacyMode: togglePrivacy.checked,
      });

      matchCard.classList.remove("hidden");
      const score = matchResult.match?.matchPercentage || matchResult.analysis?.atsScore || 75;
      matchScoreText.textContent = `${score}%`;
      matchVerdict.textContent = matchResult.match?.alignmentVerdict || "Match Calculated";

      // Render Chips
      matchedSkillsChips.innerHTML = "";
      const matched = matchResult.match?.matchedSkills || matchResult.analysis?.keywordsPresent || [];
      matched.slice(0, 8).forEach((skill) => {
        const chip = document.createElement("span");
        chip.className = "chip";
        chip.textContent = skill;
        matchedSkillsChips.appendChild(chip);
      });

      missingSkillsChips.innerHTML = "";
      const missing = matchResult.match?.missingSkills || matchResult.analysis?.keywordsMissing || [];
      missing.slice(0, 8).forEach((skill) => {
        const chip = document.createElement("span");
        chip.className = "chip";
        chip.textContent = skill;
        missingSkillsChips.appendChild(chip);
      });

      showToast("ATS Match scored successfully!");
    } catch (err) {
      showToast(`Match error: ${err.message}`);
    } finally {
      btnMatch.disabled = false;
      btnMatch.innerHTML = '<span class="icon">⚡</span> Run ATS Match';
    }
  });

  // Track Application Action
  btnTrack.addEventListener("click", async () => {
    if (!currentJobData) {
      showToast("No job detected to track.");
      return;
    }

    btnTrack.disabled = true;
    btnTrack.textContent = "Saving...";

    try {
      await apiRequest("applications/track-and-match", "POST", {
        jobTitle: currentJobData.jobTitle,
        company: currentJobData.company,
        location: currentJobData.location,
        salary: currentJobData.salary,
        jobUrl: currentJobData.jobUrl,
        jobDescription: currentJobData.jobDescription,
        status: appStatusSelect.value,
        resumeId: resumeSelect.value || undefined,
        source: "extension",
      });

      showToast(`Tracked: ${currentJobData.company}`);
    } catch (err) {
      showToast(`Tracking error: ${err.message}`);
    } finally {
      btnTrack.disabled = false;
      btnTrack.innerHTML = '<span class="icon">📌</span> Track Application';
    }
  });

  // Load Recent Applications
  async function loadRecentApplications() {
    recentAppsList.innerHTML = '<div class="empty-state">Loading...</div>';
    try {
      const data = await apiRequest("applications");
      const apps = data.applications || [];

      if (!apps.length) {
        recentAppsList.innerHTML = '<div class="empty-state">No applications tracked yet.</div>';
        return;
      }

      recentAppsList.innerHTML = "";
      apps.slice(0, 8).forEach((app) => {
        const item = document.createElement("div");
        item.className = "app-item";
        item.innerHTML = `
          <div>
            <div class="app-title-text">${app.jobTitle}</div>
            <div class="app-comp-text">${app.company} · ${app.matchScore ? app.matchScore + "% match" : "No score"}</div>
          </div>
          <span class="status-pill ${app.status}">${app.status}</span>
        `;
        recentAppsList.appendChild(item);
      });
    } catch {
      recentAppsList.innerHTML = '<div class="empty-state">Login to view applications.</div>';
    }
  }

  btnRefreshApps.addEventListener("click", loadRecentApplications);

  btnOpenDashboard.addEventListener("click", () => {
    chrome.tabs.create({ url: "http://localhost:5173/applications" });
  });

  // Save Settings
  btnSaveSettings.addEventListener("click", async () => {
    await chrome.storage.local.set({
      apiUrl: inputApiUrl.value.trim(),
      token: inputAuthToken.value.trim(),
      privacyMode: togglePrivacy.checked,
    });
    showToast("Settings saved!");
    checkConnection();
    loadResumes();
  });

  // Quick Login
  btnPopupLogin.addEventListener("click", async () => {
    const email = loginEmail.value.trim();
    const password = loginPassword.value;
    if (!email || !password) {
      showToast("Email and password required");
      return;
    }

    try {
      const res = await apiRequest("auth/login", "POST", { email, password });
      if (res?.token) {
        await chrome.storage.local.set({ token: res.token });
        inputAuthToken.value = res.token;
        showToast("Logged in successfully!");
        checkConnection();
        loadResumes();
      }
    } catch (err) {
      showToast(`Login failed: ${err.message}`);
    }
  });

  // Initialize
  await checkConnection();
  await loadResumes();
  await detectJobFromActiveTab();
});
