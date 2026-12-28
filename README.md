# FinGuard AI

**Autonomous Multimodal Fraud-Triage & Risk-Modeling Agent for Indian Banking & Fintech Operations**

- **Live Demo (Google Cloud Run):** [https://finguard-ai-gxvdltse5a-el.a.run.app](https://finguard-ai-gxvdltse5a-el.a.run.app)
- **Live Health Check:** [https://finguard-ai-gxvdltse5a-el.a.run.app/health](https://finguard-ai-gxvdltse5a-el.a.run.app/health)
- **Source Code (GitHub):** [https://github.com/govardhan-morsu/finguard-ai-google-sprint](https://github.com/govardhan-morsu/finguard-ai-google-sprint)
- **Event:** Gemini 4 Sprints — Hyderabad Edition (Finance Theme, December 2026)

> **Synthetic Data Disclaimer:** All 304 transactions, 12 dispute cases, 6 evidence files (receipts, bank statements, UPI screenshots), and 10 policy rules in this repository are 100% synthetic. No real customer, card, UPI, or banking data is used.

---

## Problem Statement

Fraud and dispute operations teams at Indian banks and fintechs process surging volumes of **Card (POS / E-Commerce)**, **UPI (NPCI UDIR)**, and **SME (NEFT)** alerts. Analysts routinely cross-check core banking ledgers against customer-uploaded PNG receipts, PDF bank statements, and UPI app screenshots under tight RBI zero-liability and NPCI dispute windows. Manual reconciliation leads to slow containment on active fraud and frustrating false positives for legitimate customers.

**FinGuard AI** automates end-to-end dispute triage using live **Gemini 4** multimodal reasoning via the unified `google-genai` Interactions API:

1. **Fast Pre-Triage (`gemini-4-hydrogen`):** Classifies payment channel, likely fraud pattern, priority, and whether attached evidence needs deep multimodal inspection.
2. **Multimodal Verification & Structured Scoring (`gemini-helium`):** Cross-verifies PNG receipts, PDF bank statements, and UPI screenshots against the core ledger and last 10 account transactions, producing a strict Pydantic v2 JSON assessment (`0–100` score, `LOW`/`MEDIUM`/`HIGH` band, policy citations, and step-by-step reasoning trace).
3. **Escalated Orchestration & HITL Function Calling (`gemini-4-neon` with `gemini-helium` fallback):** Proposes grounded banking actions via declared tools. High-impact actions (`freeze_card`, `initiate_chargeback`, `escalate_to_analyst`, `generate_case_brief`) require one-click analyst approval and write an IST-timestamped entry to the audit trail; verified low-risk false positives (`LOW <= 25`) auto-clear via `auto_resolve`.
4. **Grounded Analyst Q&A Copilot (`gemini-helium`):** Answers ad-hoc analyst questions citing exact INR amounts, `TXN-*` IDs, evidence findings, and `RULE-*` policy IDs.

---

## System Architecture

```mermaid
flowchart LR
    A["Fraud Analyst Browser<br/>React + Tailwind Dashboard"] -->|HTTPS| B["Google Cloud Run (asia-south1)<br/>FastAPI + Compiled SPA"]
    B -->|Load Ledger & Policy Book| C[("Synthetic Dataset<br/>304 Txns · 12 Cases · 10 Rules")]
    B -->|Read 4 PNG / 2 PDF + Custom Uploads| D[("Evidence Store<br/>Receipts · Statements · UPI")]
    B -->|"1. Fast Pre-Triage"| H["gemini-4-hydrogen"]
    B -->|"2. Multimodal Verify +<br/>0-100 JSON Score + Q&A"| E["gemini-helium"]
    B -->|"3. Escalated Investigation +<br/>5 HITL Tool Calls"| N["gemini-4-neon<br/>fallback: gemini-helium"]
    H -->|PreTriageResult JSON| B
    E -->|FinGuardRiskAssessment JSON| B
    N -->|Tool Calls + Case Brief| B
    B -->|One-Click HITL Approval + IST Audit Log| A
    S["Google Secret Manager<br/>gemini-api-key:latest"] -.->|GEMINI_API_KEY| B
```

### Tech Stack
- **Backend:** Python 3.13, FastAPI, Uvicorn, Pydantic v2, `google-genai >= 3.8.0` (stable `v1` Interactions API)
- **Frontend:** Vite 6, React 19, TypeScript, Tailwind CSS v4, Lucide icons (compiled in a 2-stage `Dockerfile` and served directly by FastAPI)
- **Cloud & Security:** Google Cloud Run (`asia-south1`), Google Secret Manager (`gemini-api-key:latest`), non-root container user (`appuser`), strict `.gitignore` and `.gcloudignore` excluding `.env`

---

## 3-Tier Gemini 4 Model Routing

FinGuard AI routes each case across three Gemini models using the unified `google-genai` Interactions API (`client.interactions.create`):

| Stage | Model ID | Thinking Level | Role in FinGuard AI |
|---|---|---|---|
| **1. Pre-Triage** | `gemini-4-hydrogen` | `low` | Fast channel/pattern classification, priority, `needs_deep_evidence` flag, confidence, and one-line summary. |
| **2. Multimodal Verification & Scoring** | `gemini-helium` | `medium` | Native PNG image + PDF document (288 DPI) cross-verification against core ledger and recent 10 transactions, structured `0–100` JSON risk scoring, default low/medium action proposals, and grounded Q&A. |
| **3. Complex Action Orchestration** | `gemini-4-neon` | `high` | Deep investigation, function-calling action selection, and auditor-ready case briefs for escalated cases. |

**Escalation Rules (`gemini-4-neon`):** Stage 3 escalates to `gemini-4-neon` when any of the following hold:
- `assessment.band == "HIGH"`
- Any evidence finding is `TAMPERED`, `MISMATCH`, or `PHISHING_INDICATOR`
- Account segment is `SME`
- Pre-triage confidence is `< 0.70`

**Graceful Fallback:** If `gemini-4-neon` (paid tier) returns a permission, tier, or quota error, Stage 3 automatically retries on `gemini-helium` and transparently records `fallback_triggered`, `fallback_reason`, and the actual `models_used` in both the API response and top header badges.

**Anti-Leakage Guardrail:** Ground-truth evaluation fields (`ground_truth_label`, `expected_risk_band`, `expected_score_range`, `expected_action`, `fraud_pattern`, `demo_role`) are stripped in `app/data_store.py` before any case payload enters a Gemini prompt.

---

## Live Demo Screenshots (Google Cloud Run)

All screenshots below were captured directly from the live Cloud Run deployment (`MOCK_MODE=0`, real Gemini API calls):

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

Every approved, rejected, or auto-executed action writes an IST-timestamped entry (`+05:30`) to the case audit trail.

---

## Policy Rulebook & Synthetic Dispute Queue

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

The dataset includes **12 dispute cases** (`CASE-001` through `CASE-012`) across Retail and SME accounts with **6 attached evidence files** (4 PNG + 2 PDF), plus `+ Upload Custom Case` for live ad-hoc PNG/JPG/PDF testing.

---

## API Reference

| Method & Endpoint | Description |
|---|---|
| `GET /` | Serves the compiled React analyst dashboard SPA |
| `GET /health` | Returns `status`, `mock_mode`, `has_gemini_api_key`, `model_routing`, and dataset counts |
| `GET /api/cases` | Lists dispute cases with optional `channel`, `segment`, `with_evidence`, and `search` filters |
| `GET /api/cases/{case_id}` | Full case detail, linked ledger transactions, last 10 account transactions, evidence URLs, latest triage, and audit log |
| `GET /evidence/{filename}` | Safely serves static or uploaded PNG/JPG/PDF evidence with proper MIME types |
| `POST /api/cases/upload-custom` | Multipart form upload to create a custom synthetic dispute case with optional PNG/JPG/PDF evidence |
| `POST /api/cases/{case_id}/triage` | Runs the 3-stage Gemini 4 triage pipeline (`hydrogen → helium → neon/helium`) |
| `POST /api/cases/{case_id}/actions/approve` | Approves or rejects a proposed HITL action and appends an IST audit log entry |
| `POST /api/cases/{case_id}/qa` | Answers grounded analyst questions using `gemini-helium` |

---

## Local Development

### Prerequisites
- Python 3.13+
- Node.js 22+
- A Gemini API key set in local `.env` (`GEMINI_API_KEY=...`; never committed)

### 1. Backend Setup & Run
```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt

# Build the React frontend once so FastAPI serves it at http://localhost:8080/
cd frontend && npm ci && npm run build && cd ..

# Run live against Gemini API
set -a && source .env && set +a
MOCK_MODE=0 uvicorn app.main:app --reload --port 8080
```

For hot-reloading UI development, run the Vite dev server in a second terminal (`cd frontend && npm run dev`, which proxies `/api`, `/health`, and `/evidence` to `127.0.0.1:8080`). To test offline UI layout without calling Gemini, set `MOCK_MODE=1` (displays an amber `MOCK MODE` banner).

### 2. Smoke Tests
```bash
# Offline endpoint + HITL/Q&A contract tests
MOCK_MODE=1 python smoke_test.py

# Live Gemini API verification (requires GEMINI_API_KEY)
set -a && source .env && set +a
MOCK_MODE=0 python smoke_test.py --live-gemini
```

---

## Deploying to Google Cloud Run

The multi-stage [`Dockerfile`](Dockerfile) builds `frontend/` with `node:22-slim`, copies the compiled SPA into `app/static/` on `python:3.13-slim`, switches to non-root `appuser`, and binds `uvicorn` to `0.0.0.0:${PORT:-8080}`.

Deploy from the terminal with `GEMINI_API_KEY` injected from Google Secret Manager:

```bash
gcloud run deploy finguard-ai \
  --source=. \
  --region=asia-south1 \
  --project=gemini-sprints26hyd-1306 \
  --no-invoker-iam-check \
  --set-env-vars=MOCK_MODE=0 \
  --set-secrets=GEMINI_API_KEY=gemini-api-key:latest \
  --quiet
```

*(If org IAM restricts `--no-invoker-iam-check`, use `--allow-unauthenticated`.)*

Verify the live deployment:
```bash
curl -s https://finguard-ai-gxvdltse5a-el.a.run.app/health | python3 -m json.tool
```

---

## Repository Layout

```text
finguard-ai-google-sprint/
├── Dockerfile                  # 2-stage Node 22 + Python 3.13 non-root Cloud Run image
├── requirements.txt            # FastAPI, Pydantic v2, google-genai >= 3.8.0, Uvicorn
├── smoke_test.py               # Automated endpoint + live Gemini verification
├── app/
│   ├── main.py                 # FastAPI routes + SPA static serving
│   ├── gemini_service.py       # 3-tier Gemini 4 routing, HITL policy engine, grounded Q&A
│   ├── data_store.py           # Synthetic dataset loader + anti-leakage filter + upload store
│   └── schemas.py              # Pydantic v2 structured output & API contracts
├── frontend/                   # Vite + React 19 + TypeScript + Tailwind v4 dashboard
├── prompts/                    # System prompts, JSON risk schema, 5 flat tool declarations
├── data/                       # 304 synthetic txns, 12 dispute cases, 10 policy rules
├── evidence/                   # 6 synthetic multimodal files (4 PNG, 2 PDF)
├── screenshots/                # Live Cloud Run captures (CASE-001, CASE-007, CASE-009)
├── demo/                       # 2–3 minute judge demo script & Q&A prep
└── checklists/                 # Architecture overview & submission checklist
```
