# FinGuard AI v2.0

**Institutional 3-Tier Multimodal Fraud-Triage, Data & Evidence Studio, and Risk-Modeling Platform for Indian Banking & Fintech Operations**

- **Live Demo v2.0 (3-Tier Firestore + GCS, Primary):** [https://finguard-ai-v2-872285239109.asia-south1.run.app](https://finguard-ai-v2-872285239109.asia-south1.run.app)
- **Live Health Check v2.0:** [https://finguard-ai-v2-872285239109.asia-south1.run.app/health](https://finguard-ai-v2-872285239109.asia-south1.run.app/health)
- **Live Backup v1.0.0 (Untouched Baseline):** [https://finguard-ai-gxvdltse5a-el.a.run.app](https://finguard-ai-gxvdltse5a-el.a.run.app) (Git tag `v1.0.0`, branch `release/v1.0.0`)
- **Source Code (GitHub):** [https://github.com/govardhan-morsu/finguard-ai-google-sprint](https://github.com/govardhan-morsu/finguard-ai-google-sprint)
- **Design System Spec:** [DESIGN.md](DESIGN.md) ("Swiss Private Banking Desk" via `/taste-design`)
- **Event:** Gemini 4 Sprints — Hyderabad Edition (Finance Theme, December 2026)

> **Synthetic Data Disclaimer:** All 304 baseline transactions, 12 baseline dispute cases, 6 baseline evidence files (receipts, bank statements, UPI screenshots), downloadable studio templates, and 10 policy rules in this repository are 100% synthetic. No real customer, card, UPI, or live banking PII is used.

---

## Problem Statement

Fraud and dispute operations teams at Indian banks and fintechs process surging volumes of **Card (POS / E-Commerce)**, **UPI (NPCI UDIR)**, and **SME (NEFT)** alerts. Analysts routinely cross-check core banking ledgers against customer-uploaded PNG/JPG receipts, PDF bank statements, and UPI app screenshots under tight RBI zero-liability and NPCI dispute windows. Manual reconciliation leads to slow containment on active fraud and frustrating false positives for legitimate customers.

**FinGuard AI v2.0** automates end-to-end dispute triage using live **Gemini 4** multimodal reasoning via the unified `google-genai` Interactions API inside an isolated, persistent multi-user 3-tier cloud architecture:

1. **Fast Pre-Triage (`gemini-4-hydrogen`):** Classifies payment channel, likely fraud pattern, priority, and whether attached evidence needs deep multimodal inspection.
2. **Multimodal Verification & Structured Scoring (`gemini-helium`):** Streams PNG/JPG receipts, PDF bank statements, and UPI screenshots directly from Google Cloud Storage (or baseline evidence) and cross-verifies them against the user's live transaction ledger and last 10 account transactions, producing a strict Pydantic v2 JSON assessment (`0–100` score, `LOW`/`MEDIUM`/`HIGH` band, policy citations, and step-by-step reasoning trace).
3. **Escalated Orchestration & HITL Function Calling (`gemini-4-neon` with `gemini-helium` fallback):** Proposes grounded banking actions via declared tools. High-impact actions (`freeze_card`, `initiate_chargeback`, `escalate_to_analyst`, `generate_case_brief`) require one-click analyst approval and write an IST-timestamped entry to the persistent audit trail; verified low-risk false positives (`LOW <= 25`) auto-clear via `auto_resolve`.
4. **Grounded Analyst Q&A Copilot (`gemini-helium`):** Answers ad-hoc analyst questions citing exact INR amounts, `TXN-*` IDs, evidence findings, and `RULE-*` policy IDs, persisting full Q&A threads per case in Firestore.

---

## What's New in FinGuard AI v2.0

- **True 3-Tier Cloud Persistence + Offline SQLite Parity:**
  - **Tier 1 (Presentation):** React 19 + TypeScript + Tailwind CSS v4 SPA served directly by FastAPI.
  - **Tier 2 (Stateless Compute):** Google Cloud Run (`finguard-ai-v2` in `gdp-event-zrbwsy`, `asia-south1`) enforcing stateless `PyJWT` authentication, per-user tenant isolation, and strict ground-truth anti-leakage.
  - **Tier 3 (Data & Blob Storage):** Google Cloud Firestore `(default)` Native Mode (`asia-south1`) storing baseline records (`304` txns, `12` cases, `6` evidences) plus isolated per-user collections (`users/{uid}/{transactions,evidences,cases,triage_runs,audit_logs,qa_messages}`), paired with private Google Cloud Storage (`gs://finguard-ai-v2-evidence-zrbwsy`) for multimodal evidence blobs. Includes automatic `SQLiteLocalBackend` (`STORAGE_BACKEND=sqlite`) parity for offline local development and automated smoke tests.
- **Multi-User Accounts + Mandatory Privacy Policy & AI Consent Gate (`2026.12-v2`):**
  - Supports **Email/Password Sign-Up & Sign-In** (`PBKDF2-HMAC-SHA256` with 310,000 iterations + `PyJWT` HS256) and a **1-Click Isolated Demo Workspace** for rapid judge evaluation.
  - Enforces a mandatory pre-signup **Privacy Policy & AI Data Terms** gate (`PrivacyPolicyModal` + backend `HTTP 400` check) requiring explicit user consent that uploaded test transactions, dispute claims, and multimodal evidence files are processed by Gemini AI models for fraud verification, risk evaluation, and AI model training and improvement purposes (persisted with `privacy_consented_at_ist` in Firestore).
- **Interactive Data & Evidence Studio:**
  - **Zone 1 — Preparation Blueprint & Scenario Seeders:** Field-by-field ledger specification, `RULE-*` cross-verification guide, downloadable `.csv` and `.json` templates, and 1-click live scenario seeders (*Altered Restaurant Invoice*, *UPI Mule Burst*, *Legitimate Corporate Hotel*).
  - **Zone 2 — Live Transaction Ledger:** Drag-and-drop bulk `.csv` / `.json` importer (up to 500 rows with row-level validation) + inline real-time transaction entry form + searchable `Geist Mono` ledger with 1-click `Dispute this txn` handoff.
  - **Zone 3 — Multi-File Evidence Vault & Dispute Composer:** Upload multiple `.png`, `.jpg`, `.jpeg`, and `.pdf` files (`<= 10 MB` each) with SHA-256 integrity digests to GCS, link real `primary_txn_id` and `related_txn_ids` from the live ledger (`POST /api/cases`), or attach extra evidence directly inside any open case (`POST /api/cases/{case_id}/evidences`).
- **"Swiss Private Banking Desk" UI Overhaul ([DESIGN.md](DESIGN.md)):**
  - Calibrated daylight Zinc neutrals (`#FAFAFA` Alabaster Canvas, `#FFFFFF` Pure Ledger Sheet, `#F4F4F5` Warm Stone Tint, `#18181B` Charcoal Ink, `1px` `#E4E4E7` hairlines), single low-glare **Veridian Teal (`#0F766E`)** brand accent, `Geist` + `Geist Mono` (`tabular-nums` on every INR amount, score, latency, `CASE-*`/`TXN-*`/`RULE-*` ID, SHA-256 prefix, and IST timestamp), zero Indigo/purple/neon glows, and zero emojis.

---

## 3-Tier System Architecture (`v2.0.0`)

```mermaid
flowchart LR
    subgraph Tier1["Tier 1 · Presentation (React 19 + Geist / Geist Mono SPA)"]
        UI1["Auth & Privacy Consent Gate<br/>(Sign-Up · Sign-In · 1-Click Demo)"]
        UI2["Triage Investigation Desk<br/>(Queue · Evidence · Risk · HITL · Q&A)"]
        UI3["Data & Evidence Studio<br/>(Prep Blueprint · CSV/JSON & Live Txns · Vault)"]
    end

    subgraph Tier2["Tier 2 · Cloud Run: finguard-ai-v2 (gdp-event-zrbwsy · asia-south1)"]
        API["FastAPI Stateless Service<br/>PyJWT Auth · Anti-Leakage · Scope Isolation"]
        GEM["Gemini 4 Interactions Service<br/>google-genai >= 3.8.0"]
    end

    subgraph Tier3["Tier 3 · Persistent Data Tier (asia-south1)"]
        FS[("Cloud Firestore (default) Native<br/>baseline_* + users/{uid}/*<br/>txns · cases · triage · audit · qa")]
        GCS[("Cloud Storage Bucket<br/>gs://finguard-ai-v2-evidence-zrbwsy<br/>Private PNG / JPG / PDF Blobs")]
        SM["Secret Manager<br/>gemini-api-key · finguard-jwt-secret"]
    end

    subgraph Models["Gemini 4 3-Model Routing"]
        M1["1. gemini-4-hydrogen (low)<br/>Fast Pre-Triage"]
        M2["2. gemini-helium (medium)<br/>Multimodal Verify + 0-100 JSON + Q&A"]
        M3["3. gemini-4-neon (high)<br/>Escalated HITL Orchestrator<br/>(fallback: gemini-helium)"]
    end

    UI1 & UI2 & UI3 -->|"HTTPS + Bearer JWT / Cookie"| API
    API <-->|"Structured Docs & Audit"| FS
    API <-->|"SHA-256 Evidence Streams"| GCS
    SM -.->|"GEMINI_API_KEY & FINGUARD_JWT_SECRET"| API
    API --> GEM
    GEM --> M1 --> M2 --> M3
```

### Tech Stack
- **Backend:** Python 3.13, FastAPI, Uvicorn, Pydantic v2, `google-genai >= 3.8.0` (stable `v1` Interactions API), `google-cloud-firestore >= 2.19.0`, `google-cloud-storage >= 2.18.0`, `PyJWT >= 2.9.0`, stdlib `hashlib.pbkdf2_hmac`
- **Frontend:** Vite 6, React 19, TypeScript, Tailwind CSS v4, `Geist` & `Geist Mono` typography, Lucide geometric icons (compiled in a 2-stage `Dockerfile` and served by FastAPI)
- **Cloud & Security:** Google Cloud Run (`finguard-ai-v2`, `asia-south1` in `gdp-event-zrbwsy`), Cloud Firestore Native, Cloud Storage (`--uniform-bucket-level-access --public-access-prevention`), Secret Manager (`gemini-api-key:latest`, `finguard-jwt-secret:latest`), non-root container user (`appuser`)

---

## 3-Tier Gemini 4 Model Routing

FinGuard AI routes each case across three Gemini models using the unified `google-genai` Interactions API (`client.interactions.create`):

| Stage | Model ID | Thinking Level | Role in FinGuard AI |
|---|---|---|---|
| **1. Pre-Triage** | `gemini-4-hydrogen` | `low` | Fast channel/pattern classification, priority, `needs_deep_evidence` flag, confidence, and one-line summary. |
| **2. Multimodal Verification & Scoring** | `gemini-helium` | `medium` | Native PNG/JPG image + PDF document (288 DPI) cross-verification against core ledger and recent 10 transactions, structured `0–100` JSON risk scoring, default low/medium action proposals, and grounded Q&A. |
| **3. Complex Action Orchestration** | `gemini-4-neon` | `high` | Deep investigation, function-calling action selection, and auditor-ready case briefs for escalated cases. |

**Escalation Rules (`gemini-4-neon`):** Stage 3 escalates to `gemini-4-neon` when any of the following hold:
- `assessment.band == "HIGH"`
- Any evidence finding is `TAMPERED`, `MISMATCH`, or `PHISHING_INDICATOR`
- Account segment is `SME`
- Pre-triage confidence is `< 0.70`

**Graceful Fallback:** If `gemini-4-neon` (paid tier) returns a permission, tier, or quota error, Stage 3 automatically retries on `gemini-helium` and transparently records `fallback_triggered`, `fallback_reason`, and the actual `models_used` in both the API response and top masthead badges.

**Anti-Leakage Guardrail:** Ground-truth evaluation fields (`ground_truth_label`, `expected_risk_band`, `expected_score_range`, `expected_action`, `fraud_pattern`, `demo_role`) are stripped in `app/storage.py` (`UserScopedStore.get_prompt_safe_case`) and `app/data_store.py` before any case payload enters a Gemini prompt.

---

## Live Demo Screenshots (Google Cloud Run)

Baseline hero case captures from Google Cloud Run (`MOCK_MODE=0`, real Gemini 4 API calls; preserved on [v1.0.0 backup](https://finguard-ai-gxvdltse5a-el.a.run.app) and upgraded with the Swiss Private Banking Desk UI & Data Studio on [v2.0 primary](https://finguard-ai-v2-872285239109.asia-south1.run.app)):

### 1. `CASE-001` — Tampered Receipt Caught (`HIGH · 80/100`, `Hydrogen → Helium → Neon`)
Gemini detects that line items on `case001_receipt_tampered.png` sum to `₹4,850` while the red bold Grand Total was altered 10× to `₹48,500`, contradicting both the core ledger (`TXN-20001`) and `case001_bank_statement.pdf`. Triggers `RULE-EVID-01` and queues `escalate_to_analyst` + `generate_case_brief` for analyst approval.

![CASE-001 Tampered Receipt Triage](screenshots/case001_tampered.png)

### 2. `CASE-007` — Legitimate Business Travel Cleared (`LOW · 10/100`, `Hydrogen → Helium → Helium`)
Gemini corroborates `case007_hotel_receipt_legit.png` (`₹54,200` at Taj MG Road Bengaluru) with the customer's prior IndiGo HYD–BLR flight (`TXN-20013`) on trusted device `DEV-1001-A`, applies `RULE-FP-01`, and automatically executes `auto_resolve` (`Score <= 25`) with an IST audit trail entry.

![CASE-007 False Positive Cleared](screenshots/case007_false_positive.png)

### 3. `CASE-009` — UPI Collect-Request KYC Phishing (`HIGH · 78/100`, `Hydrogen → Helium → Neon`)
Gemini inspects `case009_upi_dispute_screenshot.png`, flags `PHISHING_INDICATOR` on `kyc.support.verify@okaxis` (`UNVERIFIED INDIVIDUAL A/C`, urgent fake KYC block threat, `UTR 635917441908`), cites `RULE-UPI-01`, and proposes an `NPCI_UPI_UDIR` reversal via `initiate_chargeback` gated behind analyst approval.

![CASE-009 UPI Collect Phishing Triage](screenshots/case009_upi_phishing.png)

---

## Human-in-the-Loop Function-Calling Tools

Declared in [`prompts/function_declarations.json`](prompts/function_declarations.json) as flat Interactions API tool schemas:

| Tool | Purpose | Approval Policy |
|---|---|---|
| `freeze_card` | Freeze card or block outbound UPI/NEFT to halt active fraud (velocity burst, impossible travel, ATO, card testing) | **Always requires analyst approval** |
| `initiate_chargeback` | File a card network chargeback or NPCI UPI UDIR reversal (`RULE-UPI-01`, `RULE-DUP-01`) | **Always requires analyst approval** |
| `auto_resolve` | Clear a verified false positive (`RULE-FP-01`) and notify the customer | **Auto-executes only when `LOW` and `score <= 25`**; otherwise requires approval |
| `escalate_to_analyst` | Route tampered-evidence, MCC mismatch, or friendly-fraud disputes to specialist queues (`DOCUMENT_FORENSICS`, `TRANSACTION_LAUNDERING`, `FRIENDLY_FRAUD_REVIEW`) | **Always requires analyst approval** |
| `generate_case_brief` | Produce an auditor-ready compliance brief citing `TXN-*` IDs, IST timestamps, INR amounts, evidence findings, and `RULE-*` IDs | **Always requires analyst approval** |

Every approved, rejected, or auto-executed action writes a persistent IST-timestamped entry (`+05:30`) to the user's isolated case audit trail.

---

## Policy Rulebook & Dispute Workspace

FinGuard AI grounds every signal against 10 Indian banking policy rules in [`data/policy_rules.md`](data/policy_rules.md):

| Rule ID | Pattern | Risk Adjustment |
|---|---|---|
| `RULE-VEL-01` | UPI/Card velocity burst (`>= 4` transfers in 10 min or `> ₹1,00,000` in 15 min to new VPAs) | `+40` (`freeze_card`) |
| `RULE-GEO-01` | Impossible travel (`> 300 km` physical POS within 60 min) | `+45` (`freeze_card`) |
| `RULE-DEV-01` | Unseen device + high value (`> ₹50,000` Retail / `> ₹2,00,000` SME) off-hours or foreign/VPN IP | `+40` (`freeze_card`) |
| `RULE-EVID-01` | Multimodal receipt/invoice tampering or ledger/statement amount mismatch | `+50` (`escalate_to_analyst` + `generate_case_brief`) |
| `RULE-EVID-02` | Receipt merchant/category contradicts posted MCC (suspected transaction laundering) | `+35` (`escalate_to_analyst`) |
| `RULE-UPI-01` | UPI collect-request social engineering impersonating KYC/bank support | `+40` (`initiate_chargeback` via NPCI UDIR) |
| `RULE-CARD-01` | Card testing probe (`>= 2` sub-₹100 international auths followed by high-value spike) | `+45` (`freeze_card`) |
| `RULE-FF-01` | Friendly fraud indicator on trusted home device, IP, and 3DS OTP | `MEDIUM 45–68` (`escalate_to_analyst`) |
| `RULE-DUP-01` | Duplicate billing error (identical debit within 60 seconds on trusted device) | `MEDIUM 32–52` (`initiate_chargeback`) |
| `RULE-FP-01` | False-positive clearance (corroborated flight/hotel travel or recurring SME vendor) | `-35`, cap `LOW <= 25` (`auto_resolve`) |

---

## v2.0 API Reference

| Method & Endpoint | Auth | Description |
|---|---|---|
| `GET /` | Public | Serves the compiled React 19 SPA (`AuthConsentGate`, `Triage Desk`, `Data & Evidence Studio`) |
| `GET /health` | Public | Reports `version: "2.0.0"`, `db_backend` (`firestore` / `sqlite`), `gcs_bucket_configured`, `mock_mode`, `has_gemini_api_key`, `model_routing`, and baseline counts |
| `GET /api/auth/privacy-policy` | Public | Returns Privacy Policy `2026.12-v2` clauses and mandatory Gemini AI training/verification consent label |
| `POST /api/auth/signup` | Public | Registers a multi-user account (`HTTP 400` unless `privacy_consent_accepted == true`) and returns 7-day JWT |
| `POST /api/auth/login` | Public | Verifies email + `PBKDF2-HMAC-SHA256` password and returns JWT + user profile |
| `POST /api/auth/demo` | Public | Launches an isolated persistent Demo Workspace (`HTTP 400` unless `privacy_consent_accepted == true`) |
| `GET /api/auth/me` | JWT | Returns authenticated user profile + isolated `workspace_stats` (`baseline_*` & `custom_*` counts) |
| `POST /api/auth/logout` | Public | Clears `fg_session` cookie |
| `POST /api/workspace/reset` | JWT | Resets only the current user's custom transactions, vault evidences, disputes, triage runs, and logs |
| `GET /api/transactions` | JWT | Lists ledger transactions filtered by `scope` (`all`/`custom`/`baseline`), `account_id`, `channel`, `search` |
| `POST /api/transactions` | JWT | Records a real-time test transaction into the authenticated user's persistent ledger |
| `POST /api/transactions/upload` | JWT | Bulk imports `.csv` or `.json` transaction files (up to 500 rows) with row-level schema validation |
| `GET /api/transactions/templates/{fmt}` | Public / JWT | Downloads ready-to-edit synthetic `.csv` or `.json` test transaction templates |
| `GET /api/evidences` | JWT | Lists Evidence Vault metadata (`scope=all\|custom\|baseline`) with SHA-256 digests and preview URLs |
| `POST /api/evidences/upload` | JWT | Multipart upload for single or multiple `.png`/`.jpg`/`.jpeg`/`.pdf` files (`<= 10 MB`) to GCS/disk |
| `GET /evidence/{filename}` | Public / JWT | Streams static baseline evidence or authenticated user-uploaded GCS/disk blobs |
| `GET /api/cases` | JWT | Lists dispute cases (`scope=all\|custom\|baseline`, `channel`, `segment`, `with_evidence`, `search`) |
| `POST /api/cases` | JWT | Creates a persistent dispute case linked to real `primary_txn_id`, `related_txn_ids`, and Vault evidences |
| `POST /api/cases/{case_id}/evidences` | JWT | Attaches additional Evidence Vault files onto an existing custom or baseline case |
| `POST /api/cases/upload-custom` | JWT | Backward-compatible multipart custom dispute + single file creator |
| `GET /api/cases/{case_id}` | JWT | Full case detail, linked/recent ledger rows, evidence URLs, latest triage, `audit_log`, and `qa_history` |
| `POST /api/cases/{case_id}/triage` | JWT | Runs the 3-stage Gemini 4 triage pipeline (`hydrogen → helium → neon/helium`) and persists results |
| `POST /api/cases/{case_id}/actions/approve` | JWT | Approves or rejects a proposed HITL action and persists an IST audit entry |
| `POST /api/cases/{case_id}/qa` | JWT | Answers grounded analyst questions via `gemini-helium` and persists the Q&A exchange |

---

## Local Development (`STORAGE_BACKEND=sqlite`)

### Prerequisites
- Python 3.13+
- Node.js 22+
- A Gemini API key set in local `.env` (`GEMINI_API_KEY=...`; never committed)

### 1. Backend & Frontend Setup
```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt

# Build the React frontend once so FastAPI serves it at http://localhost:8080/
cd frontend && npm ci && npm run build && cd ..

# Run locally with SQLite + local disk persistence and live Gemini 4 API
set -a && source .env && set +a
MOCK_MODE=0 STORAGE_BACKEND=sqlite uvicorn app.main:app --reload --port 8080
```

For hot-reloading UI work, run `cd frontend && npm run dev` in a second terminal (proxies `/api`, `/health`, and `/evidence` to `127.0.0.1:8080`). To test offline without calling Gemini, set `MOCK_MODE=1` (displays an amber `MOCK MODE` banner).

### 2. Automated Multi-User & Live Gemini Smoke Suite
```bash
# Offline multi-user isolation, privacy consent gate, Data Studio, HITL & container fallback suite
MOCK_MODE=1 STORAGE_BACKEND=sqlite python smoke_test.py

# Live Gemini 4 API verification (gemini-helium structured JSON + gemini-4-neon availability probe)
set -a && source .env && set +a
MOCK_MODE=0 STORAGE_BACKEND=sqlite python smoke_test.py --live-gemini
```

---

## Deploying to Google Cloud Run (`finguard-ai-v2`)

The multi-stage [`Dockerfile`](Dockerfile) compiles `frontend/` with `node:22-slim`, copies `frontend/dist/` into `app/static/` on `python:3.13-slim`, switches to non-root `appuser`, and binds `uvicorn` to `0.0.0.0:${PORT:-8080}`.

Deploy **FinGuard AI v2.0** to Cloud Run (`gdp-event-zrbwsy`, `asia-south1`) wired to Cloud Firestore Native `(default)`, Cloud Storage `gs://finguard-ai-v2-evidence-zrbwsy`, and Google Secret Manager (`gemini-api-key:latest` + `finguard-jwt-secret:latest`):

```bash
gcloud run deploy finguard-ai-v2 \
  --source=. \
  --region=asia-south1 \
  --project=gdp-event-zrbwsy \
  --no-invoker-iam-check \
  --set-env-vars=MOCK_MODE=0,STORAGE_BACKEND=firestore,GOOGLE_CLOUD_PROJECT=gdp-event-zrbwsy,GCS_EVIDENCE_BUCKET=finguard-ai-v2-evidence-zrbwsy \
  --set-secrets=GEMINI_API_KEY=gemini-api-key:latest,FINGUARD_JWT_SECRET=finguard-jwt-secret:latest \
  --quiet
```

*(If org IAM policy restricts `--no-invoker-iam-check`, substitute `--allow-unauthenticated`.)*

Verify both the primary v2.0 deployment and the untouched v1.0.0 baseline backup:
```bash
curl -s https://finguard-ai-v2-872285239109.asia-south1.run.app/health | python3 -m json.tool
curl -s https://finguard-ai-gxvdltse5a-el.a.run.app/health | python3 -m json.tool
```

---

## Repository Layout

```text
finguard-ai-google-sprint/
├── DESIGN.md                   # Semantic design system ("Swiss Private Banking Desk" via /taste-design)
├── Dockerfile                  # 2-stage Node 22 + Python 3.13 non-root Cloud Run image
├── requirements.txt            # FastAPI, Pydantic v2, google-genai>=3.8.0, Firestore, GCS, PyJWT
├── smoke_test.py               # Multi-user isolation, privacy gate, Studio, & live Gemini test suite
├── plan.md                     # Phases 1–5 (v1.0) + Phases 6–10 (v2.0 3-tier roadmap)
├── app/
│   ├── main.py                 # FastAPI v2 routes (Auth, Privacy, Studio, Vault, Triage, HITL, Q&A) + SPA
│   ├── auth.py                 # PBKDF2-HMAC-SHA256 password hashing + PyJWT HS256 bearer/cookie/query auth
│   ├── privacy_policy.py       # Privacy Policy 2026.12-v2 & Gemini AI training/verification consent terms
│   ├── storage.py              # FirestoreGCSBackend + SQLiteLocalBackend + UserScopedStore
│   ├── gemini_service.py       # 3-tier Gemini 4 routing, GCS byte streaming, HITL policy engine, Q&A
│   ├── data_store.py           # Baseline dataset helpers & strict ground-truth anti-leakage filter
│   └── schemas.py              # Pydantic v2 structured output, Auth, Studio, & API contracts
├── frontend/                   # Vite 6 + React 19 + TypeScript + Tailwind v4 (Geist + Veridian #0F766E)
│   └── src/components/         # AuthConsentGate, PrivacyPolicyModal, DataEvidenceStudio, & Triage Desk
├── prompts/                    # System prompts, JSON risk schema, 5 flat tool declarations
├── data/                       # 304 synthetic baseline txns, 12 dispute cases, 10 policy rules
├── evidence/                   # 6 synthetic multimodal baseline files (4 PNG, 2 PDF)
├── screenshots/                # Live Cloud Run captures (CASE-001, CASE-007, CASE-009)
├── demo/                       # Judge demo script & Q&A prep
└── checklists/                 # Architecture overview & submission checklist
```
