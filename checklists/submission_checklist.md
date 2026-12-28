# Final Submission Checklist (Due Tue 29 Dec 2026, 11:59 PM IST)

## Mandatory Technical Checks
- [ ] **Live Public Cloud Run URL:** Opens in an Incognito window with HTTP 200, no login wall, and `GET /health` reports `"mock_mode": false` and `"has_gemini_api_key": true`.
- [ ] **Real Gemini API Calls Verified:** Test `CASE-001`, `CASE-007`, and `CASE-009` live on the Cloud Run URL and confirm real latency, non-hardcoded responses, and honest `model_used` routing (`gemini-4-hydrogen` → `gemini-helium` → `gemini-4-neon` or `gemini-helium` fallback).
- [ ] **Zero Mock Mode in Production:** Confirm `MOCK_MODE` is `0` (or unset) on Cloud Run and no amber MOCK banner appears.
- [ ] **Secrets Hygiene:** `GEMINI_API_KEY` is stored in Google Secret Manager (`--set-secrets=GEMINI_API_KEY=gemini-api-key:latest` on project `gemini-sprints26hyd-1306`) and **NOT** committed anywhere in GitHub (`.env` excluded via `.gitignore` and `.gcloudignore`).
- [ ] **Source Code Repository:** Public GitHub repo `govardhan-morsu/finguard-ai-google-sprint` with clean `README.md`, `Dockerfile`, `requirements.txt`, synthetic `data/`, `evidence/` (6 files), prompts, and UI screenshots.
- [ ] **Architecture Overview:** Included in `README.md` (copy from `checklists/architecture_overview.md`) with Mermaid diagram and live Cloud Run URL at the top.

## Demo & Social Post (Required for Swag Verification!)
- [ ] Record a 60–90 second screen-capture backup video of `CASE-001` + `CASE-007` + Q&A on the live Cloud Run URL (great for your LinkedIn/X post and as judge backup).
- [ ] Post about your build on LinkedIn / X with all 3 required hashtags:
  **`#GoogleCloud #GoogleDeepMind #GeminiBuildathon`**
- [ ] Sample post draft:
  > Built and shipped **FinGuard AI** solo at **Gemini 4 Sprints – Hyderabad Edition** (Finance theme) at Google Hyderabad!
  >
  > FinGuard AI is an autonomous fraud-triage & risk-modeling agent for Indian Card, UPI, and SME disputes:
  > - Multimodal Gemini verification across receipts (PNG), bank statements (PDF), and UPI screenshots — catching 10x receipt digit tampering & UPI KYC phishing
  > - Explainable 0–100 structured JSON risk scoring with step-by-step policy reasoning traces
  > - Function-calling triage actions (`freeze_card`, `initiate_chargeback`, `auto_resolve`, `generate_case_brief`) with human-in-the-loop analyst approval
  > - Deployed live on Google Cloud Run!
  >
  > Live demo: <YOUR_CLOUD_RUN_URL> | Code: <YOUR_GITHUB_URL>
  > #GoogleCloud #GoogleDeepMind #GeminiBuildathon
