# PolyMorph ATS - Real-Time Job Matcher & Application Tracker Extension

Direct browser extension integration for PolyMorph. Automatically detects and scrapes job descriptions in real-time, scores ATS alignment using local or cloud reasoning, and tracks your job applications with a single click.

## Features
- **Real-Time Job Scraping**: Extracts job title, company, location, salary, and requirements from active tabs on LinkedIn, Indeed, Greenhouse, Lever, Workday, and custom career pages.
- **ATS Match Scoring**: Instant alignment scoring directly against your uploaded resume versions with keyword gap identification.
- **Automated Application Tracking**: Detects submission button clicks ("Easy Apply", "Apply Now", "Submit Application") to automatically record and update your application status.
- **Local Privacy Mode**: Supports privacy-first processing where candidate PII is scrubbed before any analysis.

## Installation in Chrome / Edge / Brave
1. Open your browser and navigate to `chrome://extensions/` (or `edge://extensions/`).
2. Toggle on **Developer mode** in the top right corner.
3. Click **Load unpacked**.
4. Select this directory (`PolyMorph/Extension`).
5. Pin the **PolyMorph ATS Tracker** icon to your browser toolbar!

## Configuration
- Default API URL: `http://localhost:5000/api`
- Open the extension popup, go to the **Settings** tab, and enter your credentials or copy your token from the PolyMorph Web App Settings.
