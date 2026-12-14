/**
 * PolyMorph ATS Extension - Background Service Worker
 * Handles network syncing, settings storage, and notification dispatch.
 */

const DEFAULT_API_BASE = "http://localhost:5000/api";

// Initialize defaults on install
chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.get(["apiUrl", "token", "privacyMode"], (res) => {
    if (!res.apiUrl) {
      chrome.storage.local.set({
        apiUrl: DEFAULT_API_BASE,
        privacyMode: true,
      });
    }
  });
});

/**
 * Send API request to PolyMorph backend with Bearer token
 */
async function callPolyMorphApi(endpoint, method = "GET", body = null) {
  const { apiUrl = DEFAULT_API_BASE, token } = await chrome.storage.local.get(["apiUrl", "token"]);

  const headers = {
    "Content-Type": "application/json",
  };

  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  const url = `${apiUrl.replace(/\/+$/, "")}/${endpoint.replace(/^\/+/, "")}`;
  const response = await fetch(url, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data?.error?.message || data?.message || `Request failed (${response.status})`);
  }

  return data;
}

// Message Dispatcher
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === "QUICK_TRACK_JOB") {
    (async () => {
      try {
        const result = await callPolyMorphApi("applications/track-and-match", "POST", {
          ...message.jobData,
          source: "extension",
        });

        // Show Chrome Notification
        chrome.notifications?.create({
          type: "basic",
          iconUrl: "icons/icon128.png",
          title: "PolyMorph ATS Tracker",
          message: `Tracked: ${message.jobData.jobTitle} at ${message.jobData.company} (Match: ${result.matchScore || "N/A"}%)`,
        });

        sendResponse({ success: true, data: result });
      } catch (err) {
        sendResponse({ success: false, error: err.message });
      }
    })();
    return true;
  }

  if (message.type === "DETECTED_APPLICATION_SUBMIT") {
    (async () => {
      try {
        const result = await callPolyMorphApi("applications/track-and-match", "POST", {
          ...message.jobData,
          status: "applied",
          source: "extension",
        });
        sendResponse({ success: true, data: result });
      } catch (err) {
        sendResponse({ success: false, error: err.message });
      }
    })();
    return true;
  }

  if (message.type === "CALL_API") {
    (async () => {
      try {
        const data = await callPolyMorphApi(message.endpoint, message.method, message.body);
        sendResponse({ success: true, data });
      } catch (err) {
        sendResponse({ success: false, error: err.message });
      }
    })();
    return true;
  }
});
