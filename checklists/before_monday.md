# Pre-Monday Prep Checklist (Complete by Sun 27 Dec Night, IST)

> **Event:** Mon 28 Dec 2026, 9:00 AM–5:30 PM IST (arrive by **8:45 AM** — entry is first-come, first-served!).
> **Venue:** Google Hyderabad, Block 1, DivyaSree Omega, Kothaguda.

> **Status note (28 Dec 2026):** Active sprint project is `gemini-sprints26hyd-1306` (region `asia-south1`, active `gcloud` account `devstar1306@gcplab.me`, Secret Manager `gemini-api-key` created `2026-12-28T06:25:51`). This replaces the earlier `finguard-gemini-sprint` placeholder below.

## 1. Google Cloud Project & Billing (Do on Sat 26 Dec!)
- [x] Open [console.cloud.google.com](https://console.cloud.google.com/) (use the account where you have billing / credits; personal Gmail is often smoother than a work-restricted org if SNAD has org policies — verify which account lets you enable APIs cleanly).
- [x] Use dedicated sprint project: `gemini-sprints26hyd-1306` (region `asia-south1`).
- [x] Enable Billing on the project (required for Cloud Run & Cloud Build; Cloud Run has a generous monthly Free Tier: first 240,000 vCPU-seconds, 450,000 GiB-seconds, and 2M requests/month free).
- [x] Enable the 4 required APIs in one command:
  ```bash
  gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com secretmanager.googleapis.com --project=gemini-sprints26hyd-1306
  ```

## 2. Gemini API Key & Free-Tier Check
- [x] API key created (`finguard-ai-goolge-sprint-v1`, project `projects/471389216721`) and stored in local `.env` (gitignored).
- [ ] Verify `gemini-helium` (and check whether `gemini-4-neon` is available on the key's tier) once the app is implemented.

## 3. Install & Authenticate `gcloud` CLI + Antigravity
- [x] Install Google Cloud CLI (`gcloud --version`).
- [x] Authenticated as `devstar1306@gcplab.me` with default project `gemini-sprints26hyd-1306` and region `asia-south1`.
- [x] Secret Manager entry `gemini-api-key` created (`2026-12-28T06:25:51`, automatic replication).
- [x] Antigravity installed and skills added to `.agents/skills/` (`gemini-api-dev`, `gemini-interactions-api`, `cloud-run-basics`, `gcloud`).

## 4. Dry-Run One Cloud Run Deploy on Sunday!
- [ ] Run a 2-minute test deploy of a simple hello app (or test this reference app) to `asia-south1` on Sunday so Artifact Registry, Cloud Build permissions, and billing are 100% proven BEFORE Monday morning.
- [ ] Confirm the public `https://...run.app/health` URL opens cleanly in an Incognito browser window.

## 5. GitHub Repo & Laptop Setup
- [ ] Create an empty public GitHub repo under `govardhan-morsu` (e.g., `finguard-ai-gemini-sprint`) ready to push Monday's live build.
- [ ] Ensure Python 3.12/3.13, Node 20+, Git, and VS Code / Antigravity are installed and updated.
- [ ] Copy `finguard-sprint-kit.zip` (especially `data/`, `evidence/`, `prompts/`, and `REBUILD_GUIDE.md`) onto your laptop Desktop so it's accessible even if venue Wi-Fi is slow.

## 6. What to Pack (Sunday Night)
- [ ] Laptop (100% charged) + original charger + USB-C hub/adapter.
- [ ] Government photo ID (Aadhaar/PAN/DL) + shortlist/RSVP confirmation email on phone for Google Hyderabad DivyaSree Omega security gate.
- [ ] Mobile hotspot ready as backup Wi-Fi.
- [ ] Water bottle + light jacket (Google offices can be chilly).
