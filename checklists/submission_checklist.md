# Final Submission Checklist (Due Tue 29 Dec 2026, 11:59 PM IST)

## Mandatory Technical Checks
- [x] **Live Public Cloud Run URL:** [https://finguard-ai-gxvdltse5a-el.a.run.app](https://finguard-ai-gxvdltse5a-el.a.run.app) opens with HTTP 200, no login wall, and `GET /health` reports `"mock_mode": false`, `"has_gemini_api_key": true`, `cases_loaded: 12`, `evidence_files_loaded: 6`, `transactions_loaded: 304`.
- [x] **Real Gemini API Calls Verified:** Tested `CASE-001` (`80/100 HIGH`, `TAMPERED`, `RULE-EVID-01`, `Hydrogen → Helium → Neon`), `CASE-007` (`10/100 LOW`, `Verified Match`, `RULE-FP-01`, `Hydrogen → Helium → Helium`, `auto_resolve` auto-executed), `CASE-009` (`78/100 HIGH`, `PHISHING_INDICATOR`, `RULE-UPI-01`, `Hydrogen → Helium → Neon`), and live **Ask AI Copilot** Q&A (`Helium`) on the Cloud Run URL with zero console errors.
- [x] **Zero Mock Mode in Production:** `MOCK_MODE=0` on Cloud Run, green `Live Gemini API` badge verified, and no amber MOCK banner appears.
- [x] **Secrets Hygiene:** `GEMINI_API_KEY` is stored in Google Secret Manager (`--set-secrets=GEMINI_API_KEY=gemini-api-key:latest` on project `gemini-sprints26hyd-1306`) and **NOT** committed anywhere in Git (`.env` excluded via `.gitignore` and `.gcloudignore`).
- [x] **Source Code Repository:** Pushed to public GitHub repo `govardhan-morsu/finguard-ai-google-sprint` with clean `README.md`, `Dockerfile`, `requirements.txt`, synthetic `data/`, `evidence/` (6 files), `prompts/`, `frontend/`, and live `screenshots/`.
- [x] **Architecture Overview:** Included in root `README.md` with Mermaid architecture diagram, 3-tier routing table, HITL tools, policy rules, screenshots, and live Cloud Run URL at the top.

## Demo & Social Post (Required for Swag Verification!)
- [x] Verified the public Cloud Run URL unauthenticated (`HTTP 200`, no login wall) on desktop (`1440×900`) and mobile (`390×844`, zero horizontal overflow, zero console errors).
- [ ] Record a 60–90 second screen-capture backup video of `CASE-001` + `CASE-007` + Q&A on the live Cloud Run URL (great for your LinkedIn/X post and as judge backup).
- [ ] Post about your build on LinkedIn / X with all 3 required hashtags:
  **`#GoogleCloud #GoogleDeepMind #GeminiBuildathon`**
- [ ] Sample post draft:
  > Built and shipped **FinGuard AI** solo at **Gemini 4 Sprints – Hyderabad Edition** (Finance theme) at Google Hyderabad!
  >
  > FinGuard AI is an autonomous fraud-triage & risk-modeling agent for Indian Card, UPI, and SME disputes:
  > - 3-tier Gemini 4 routing (`gemini-4-hydrogen` → `gemini-helium` → `gemini-4-neon`) via the `google-genai` Interactions API
  > - Multimodal verification across receipts (PNG), bank statements (PDF), and UPI screenshots — catching 10x receipt digit tampering & UPI KYC phishing
  > - Explainable 0–100 structured JSON risk scoring with step-by-step policy reasoning traces
  > - Function-calling triage actions (`freeze_card`, `initiate_chargeback`, `auto_resolve`, `escalate_to_analyst`, `generate_case_brief`) with human-in-the-loop analyst approval and IST audit logging
  > - Deployed live on Google Cloud Run!
  >
  > Live demo: https://finguard-ai-gxvdltse5a-el.a.run.app | Code: https://github.com/govardhan-morsu/finguard-ai-google-sprint
  > #GoogleCloud #GoogleDeepMind #GeminiBuildathon
