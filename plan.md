# FinGuard AI — plan.md (RPI Phase 2: Planning)

> Input: approved [research.md](research.md). Status: **awaiting HUMAN REVIEW**.
> Run in Antigravity after approval: `/implement_plan ./plan.md`, one phase per fresh conversation.
> Build from scratch. Do not write application code until this plan is approved. The backup kit (`finguard-sprint-kit`) is only for fallback reference if stuck or short on time.

## Ground rules for every phase

- **Installed skills (verified in `.agents/skills/` + `skills-lock.json` v2):**
  - `gemini-api-dev` (`google-gemini/gemini-skills`): primary AI Studio / Gemini Developer API rules, model IDs, SDK version, multimodal inputs, thinking levels.
  - `gemini-interactions-api` (`google/skills` v2.1.1): Interactions API patterns (`response_format` JSON schema, flat `function_call`/`function_result` dicts, turn-scoped parameters, `previous_interaction_id` handoffs) — **API patterns only, NOT Vertex/enterprise ADC auth**.
  - `cloud-run-basics` (`google/skills` v1.2.1): Cloud Run `--source=.` deploy, `0.0.0.0:$PORT` rule, `--set-secrets`, `--no-invoker-iam-check`, IAM roles, log troubleshooting.
  - `gcloud` (`google/skills` v1.0.6): leaf-level syntax validation (`gcloud help <leaf_command>`), `--quiet`, explicit `--project` / `--region`, single-command execution, data reduction flags, and denylist guardrails (no autonomous IAM edits, deletes, or API enabling).
- **Unified SDK & current models ONLY:**
  - Python `google-genai >= 3.8.0` (`client = genai.Client(api_key=os.environ["GEMINI_API_KEY"])`). Legacy SDKs (`google-generativeai`, `google-cloud-aiplatform`, `@google/generative-ai`, `@google-cloud/vertexai`) are **strictly unsupported** for Interactions.
  - Model IDs: `gemini-4-hydrogen` (pre-triage & quick summaries), `gemini-helium` (multimodal verification, structured 0–100 JSON scoring, grounded Q&A, default actions, and Neon fallback), `gemini-4-neon` (orchestrator for escalated/complex cases; paid tier only).
  - Never use deprecated models (`gemini-2.5-*`, `gemini-2.0-*`, `gemini-1.5-*`, `gemini-4-argon`, `gemini-3-flash-preview`).
  - Default Interactions API version is stable `v1` (no `v1beta` opt-in required for core text, multimodal, structured output, or function calling).
- **Live Gemini mode & mock boundary:** Make real Gemini API calls in live mode (`MOCK_MODE=0`). `MOCK_MODE=1` is strictly for offline UI work and must display a prominent amber `MOCK MODE` banner. Production Cloud Run always runs with `MOCK_MODE=0`.
- **Secrets hygiene:** Never commit secrets or print key values. `.env` already exists at the repo root (contains `GEMINI_API_KEY`) — create `.gitignore` **and** `.gcloudignore` excluding `.env` before any `git add` or `gcloud run deploy --source=.`.
- **Anti-leakage rule:** Never pass `ground_truth_label`, `expected_risk_band`, `expected_score_range`, `expected_action`, `fraud_pattern`, or `demo_role` from `data/dispute_cases.json` into any Gemini prompt during triage or Q&A.
- **Git identity:** Commit only as Govardhan. Verify before first commit:
  ```bash
  git config user.name; git config user.email
  # expected: govardhan-morsu / govardhan.morsu@snaddevelopers.com
  ```
  No AI/bot signatures, no "Generated with" lines, and no `Co-authored-by:` trailers. Verify with `git log --format='%an <%ae>%n%B'`.
- **Deploy target (from `research.md` §4):** Terminal `gcloud run deploy` only — **never** Antigravity or AI Studio one-click deploy.
  - Active `gcloud` account: `devstar1306@gcplab.me`
  - Project: **`gemini-sprints26hyd-1306`** *(supersedes earlier `finguard-gemini-sprint` placeholder in initial draft — confirm before running Phase 3 if you intentionally want a different project)*
  - Region: `asia-south1`
  - Secret Manager secret: `gemini-api-key:latest` injected as `GEMINI_API_KEY` (API key metadata: `finguard-ai-goolge-sprint-v1`, `projects/471389216721`).
- **Commit policy:** One clean commit at the end of each phase with a short, plain message.

## Target file layout (`finguard-ai-google-sprint/`)

Already present in workspace:
- `.agents/skills/{gemini-api-dev,gemini-interactions-api,cloud-run-basics,gcloud}/` + `skills-lock.json`
- `data/{transactions.json,transactions.csv,dispute_cases.json,policy_rules.md}` (304 txns, 12 cases, 10 rules)
- `evidence/` (6 files: `case001_receipt_tampered.png`, `case001_bank_statement.pdf`, `case005_receipt_merchant_mismatch.png`, `case007_hotel_receipt_legit.png`, `case008_sme_statement_legit.pdf`, `case009_upi_dispute_screenshot.png`)
- `checklists/{architecture_overview.md,before_monday.md,submission_checklist.md}`
- `demo/demo_script_and_qa.md`
- `.env` *(local only — MUST be ignored by `.gitignore` and `.gcloudignore`)*
- `research.md`, `plan.md`

To be created during implementation:

```text
finguard-ai-google-sprint/
├── .gitignore                 # Phase 1: excludes .env, __pycache__/, .venv/, .DS_Store, uploads/, frontend/node_modules/, frontend/dist/
├── .gcloudignore              # Phase 1: excludes .env, .venv/, .git/, frontend/node_modules/, frontend/dist/, screenshots/, checklists/, demo/
├── Dockerfile                 # Multi-stage: node:22-slim builds frontend/ -> python:3.13-slim copies dist/ to app/static/, non-root appuser, 0.0.0.0:$PORT
├── requirements.txt           # Phase 1: fastapi, uvicorn[standard], pydantic>=2, google-genai>=3.8.0, python-multipart, httpx
├── app/
│   ├── __init__.py            # Phase 1: Python package marker
│   ├── schemas.py             # Phase 1–2: Pydantic v2 models incl. PreTriageResult, FinGuardRiskAssessment, Q&A, approval
│   ├── data_store.py          # Phase 1: loads data/ (strips ground-truth fields for prompts), resolves evidence/ paths
│   ├── main.py                # Phase 1–2: FastAPI routes + serves compiled React SPA (frontend/dist/ locally or app/static/ in Cloud Run)
│   ├── gemini_service.py      # Phase 2: hydrogen -> helium -> neon (+ helium fallback), HITL tools, Q&A
│   └── static/                # Fallback placeholder; populated with compiled frontend/dist/ in multi-stage Dockerfile
├── frontend/                  # Vite + React + TypeScript + Tailwind analyst dashboard
│   ├── index.html
│   ├── package.json
│   ├── package-lock.json
│   ├── tsconfig.json
│   ├── vite.config.ts         # Proxies /api, /health, /evidence -> 127.0.0.1:8080; builds to frontend/dist/
│   └── src/                   # Modular types, API client, formatting utils, and dashboard components
├── prompts/                   # Phase 1:
│   ├── system_triage_agent.md
│   ├── pretriage_prompt.md
│   ├── multimodal_verification.md
│   ├── orchestrator_prompt.md
│   ├── case_qa_prompt.md
│   ├── risk_scoring_schema.json
│   └── function_declarations.json   # 5 flat {"type":"function",...} tool schemas
├── smoke_test.py              # Phase 2: in-process endpoint checks + --live-gemini check
├── screenshots/               # Phase 5: CASE-001, CASE-007, CASE-009 live screenshots
└── README.md                  # Phase 5: live Cloud Run URL, Mermaid architecture, routing, run/deploy, screenshots
```

---

## Phase 1: Repo hygiene, skills check, FastAPI skeleton, data/evidence, prompts, Dockerfile

**Goal:** A clean, secret-safe, runnable FastAPI skeleton serving all 12 synthetic cases and 6 evidence files before any live Gemini calls.

**Files to create/update:**
- `.gitignore`
- `.gcloudignore`
- `requirements.txt`
- `Dockerfile`
- `prompts/system_triage_agent.md`
- `prompts/pretriage_prompt.md`
- `prompts/multimodal_verification.md`
- `prompts/orchestrator_prompt.md`
- `prompts/case_qa_prompt.md`
- `prompts/risk_scoring_schema.json`
- `prompts/function_declarations.json`
- `app/__init__.py`
- `app/schemas.py`
- `app/data_store.py`
- `app/main.py`
- `app/static/index.html`

**Steps:**
1. Verify workspace & git identity (already initialized as a git repo in `finguard-ai-google-sprint`):
   ```bash
   git status -s
   git config user.name; git config user.email
   ls -la .agents/skills/ skills-lock.json
   ```
   Confirm all 4 skills are present (`gemini-api-dev`, `gemini-interactions-api`, `cloud-run-basics`, `gcloud`). Only re-run `npx skills add` if any directory is missing:
   ```bash
   npx skills add google-gemini/gemini-skills --skill gemini-api-dev --agent antigravity -p -y
   npx skills add google/skills --skill cloud-run-basics --skill gcloud --skill gemini-interactions-api --agent antigravity -p -y
   ```
2. Create `.gitignore` and `.gcloudignore` **first** so `.env` can never be committed or uploaded to Cloud Build:
   - `.gitignore`: `.env`, `.env.*`, `__pycache__/`, `*.pyc`, `.venv/`, `.DS_Store`, `uploads/`.
   - `.gcloudignore`: `.env`, `.env.*`, `.git/`, `.gitignore`, `.venv/`, `__pycache__/`, `*.pyc`, `.DS_Store`, `uploads/`, `screenshots/`, `checklists/`, `demo/`, `research.md`, `plan.md`.
3. Confirm existing `data/` (`transactions.json` 304 rows, `dispute_cases.json` 12 cases, `policy_rules.md` 10 rules) and `evidence/` (6 files: 4 PNG + 2 PDF) match 100% with no missing evidence files.
4. Write `requirements.txt`:
   - `fastapi`, `uvicorn[standard]`, `pydantic>=2.0`, `google-genai>=3.8.0`, `python-multipart`, `httpx`
   - Never add `google-generativeai` or `google-cloud-aiplatform`.
5. Write `Dockerfile` (`cloud-run-basics` security best practices):
   - Base image: `python:3.13-slim`.
   - Install `requirements.txt` with `--no-cache-dir`.
   - Create and switch to a non-root user (`appuser`).
   - Copy `app/` (including `app/static/`), `data/`, `evidence/`, and `prompts/` cleanly.
   - Bind to `0.0.0.0` and `${PORT:-8080}`: `CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8080}"]`.
6. Write all 7 files in `prompts/`:
   - `system_triage_agent.md`: analyst-grade, cites exact `RULE-*` policy IDs and `TXN-*` IDs, never fabricates amounts or transaction details.
   - `pretriage_prompt.md`: for `gemini-4-hydrogen`; classify channel, likely fraud pattern, priority (`LOW`/`MEDIUM`/`HIGH`), `needs_deep_evidence` bool, confidence (0–1), and one-line summary.
   - `multimodal_verification.md`: for `gemini-helium`; cross-verify PNG receipts, UPI screenshots, and PDF bank statements against ledger amount, merchant/MCC, and recent 10 account transactions.
   - `orchestrator_prompt.md`: for `gemini-4-neon`; weigh conflicting/high-risk/SME signals, select tool calls, and draft auditor-ready case briefs with IST timestamps and exact policy/transaction IDs.
   - `case_qa_prompt.md`: grounded answers citing exact INR amounts, `TXN-*` IDs, evidence findings, and `RULE-*` IDs.
   - `risk_scoring_schema.json`: JSON schema matching `FinGuardRiskAssessment` (`LOW` 0–30, `MEDIUM` 31–69, `HIGH` 70–100).
   - `function_declarations.json`: flat `{"type": "function", "name": ..., "description": ..., "parameters": {...}}` dicts for the 5 tools (`freeze_card`, `initiate_chargeback`, `auto_resolve`, `escalate_to_analyst`, `generate_case_brief`). Raw Python callables are not used on the Interactions API.
7. Write `app/schemas.py` with Pydantic v2 models: `PreTriageResult`, `RiskSignal`, `EvidenceFinding` (`MATCH`/`MISMATCH`/`TAMPERED`/`PHISHING_INDICATOR`), `FinGuardRiskAssessment`, `ProposedAction`, `AuditEntry`, `ApprovalRequest`, `QARequest`, `QAResponse`, `TriageResponse`.
8. Write `app/data_store.py`:
   - Loads `data/transactions.json` (handle wrapper object `{"notice", "count", "transactions"}`), `data/dispute_cases.json` (`{"notice", "count", "cases"}`), and `data/policy_rules.md`.
   - Provides `get_prompt_safe_case(case_id)` that **strips** `ground_truth_label`, `expected_risk_band`, `expected_score_range`, `expected_action`, `fraud_pattern`, and `demo_role` before passing to Gemini.
   - Resolves safe paths inside `evidence/` (guard against path traversal) and handles in-memory custom uploaded cases/files (`uploads/` or base64/temp dir).
   - Returns last 10 account transactions for context.
9. Write FastAPI skeleton in `app/main.py`:
   - `GET /` (placeholder JSON/HTML until Phase 4)
   - `GET /health` → reports `status`, `mock_mode`, `has_gemini_api_key`, `model_routing`, `cases_loaded`, `evidence_files_loaded`
   - `GET /api/cases` (supports optional filters)
   - `GET /api/cases/{case_id}` (includes recent account history + evidence URLs + any prior triage/audit state)
   - `GET /evidence/{filename}` (serves PNG/PDF with correct `Content-Type`)
   - `POST /api/cases/upload-custom` (multipart upload for custom receipt/PDF/UPI case)
   - Stubs returning `501` until Phase 2 for `POST /api/cases/{case_id}/triage`, `/actions/approve`, `/qa`.

**Verification commands:**
```bash
python3 -m venv .venv && source .venv/bin/activate && pip install -r requirements.txt
uvicorn app.main:app --reload --port 8080
# In a second terminal:
curl -s localhost:8080/health | python3 -m json.tool
curl -s localhost:8080/api/cases | head -c 400
curl -s localhost:8080/api/cases/CASE-001 | python3 -m json.tool | head -n 40
curl -s -o /dev/null -w '%{http_code} %{content_type}\n' localhost:8080/evidence/case001_receipt_tampered.png
curl -s -o /dev/null -w '%{http_code} %{content_type}\n' localhost:8080/evidence/case001_bank_statement.pdf
git status -s   # confirm .env is NOT listed as untracked/staged
```

**Done when:** `/health` returns `cases_loaded: 12`, `evidence_files_loaded: 6`, `CASE-001` returns account history + evidence URLs, PNG/PDF files serve with HTTP 200 and proper MIME types, and `.env` is ignored by both Git and `.gcloudignore`.

**Fallback:** If this phase slips past ~30 minutes, copy `main.py`, `schemas.py`, `data_store.py`, or `Dockerfile` from `finguard-sprint-kit/app/` and adapt them to the anti-leakage and `0.0.0.0:$PORT` rules above.

**Commit message:** `Scaffold FastAPI skeleton with prompts, ignore rules, and Dockerfile`

---

## Phase 2: `app/gemini_service.py` — Gemini 4 multi-model routing, 5 HITL tools, audit log, `smoke_test.py`

**Goal:** Live multi-model triage (`gemini-4-hydrogen` → `gemini-helium` → `gemini-4-neon` with fallback), multimodal PNG/PDF verification, structured 0–100 JSON scoring, 5 function-calling tools with policy-driven human-in-the-loop approval, IST audit logging, and grounded Q&A.

**Files to create/update:**
- `app/gemini_service.py`
- `app/main.py` (wire triage, approval, and Q&A endpoints)
- `smoke_test.py`

**Steps:**
1. Initialize the unified SDK client in `gemini_service.py`:
   ```python
   from google import genai
   # Never use legacy google-generativeai or google-cloud-aiplatform
   client = genai.Client(api_key=os.environ["GEMINI_API_KEY"])
   ```
   - Read model IDs from env vars with verified defaults:
     - `GEMINI_MODEL_FAST=gemini-4-hydrogen`
     - `GEMINI_MODEL_PRIMARY=gemini-helium`
     - `GEMINI_MODEL_ORCHESTRATOR=gemini-4-neon`
   - Do **not** pass `temperature`, `top_p`, `top_k`, or `thinking_budget`. Always use lowercase `thinking_level` (`"low"`, `"medium"`, `"high"`). Note: `"minimal"` errors on `gemini-4-hydrogen` and `gemini-4-neon`.
   - Keep `max_output_tokens >= 32_768` (or default synchronous cap).
   - Prefer `interaction.output_text` over indexing `steps[-1].content[0].text`.
   - Resend byte-identical `system_instruction`, `tools`, and `generation_config` on every turn (they are strictly turn-scoped and preserve 95% implicit prefix caching on prompts ≥ 4,096 tokens).
2. Implement `pretriage_case(case, recent_txns)` using `gemini-4-hydrogen`:
   - `generation_config={"thinking_level": "low", "max_output_tokens": 32_768}`
   - `response_format={"type": "text", "mime_type": "application/json", "schema": PreTriageResult.model_json_schema()}`
   - Validate via `PreTriageResult.model_validate_json(it.output_text)`.
   - Never pass a raw Pydantic class directly (`ValidationError`) or omit `mime_type="application/json"` (`HTTP 400`).
3. Implement `assess_case(case, recent_txns, evidence_files, pretriage)` using `gemini-helium`:
   - Build multimodal `input` array:
     - `{"type": "text", "text": prompt}` (prompt includes `policy_rules.md`, prompt-safe case details with ground-truth stripped, last 10 account txns, and visible text summary from pre-triage — because `previous_interaction_id` does not share hidden thoughts or KV caches across models)
     - For PNG evidence: `{"type": "image", "data": b64_bytes, "mime_type": "image/png"}`
     - For PDF evidence: `{"type": "document", "data": b64_bytes, "mime_type": "application/pdf"}` (Helium renders 288 DPI `page_image` by default)
   - `response_format={"type": "text", "mime_type": "application/json", "schema": FinGuardRiskAssessment.model_json_schema()}`
   - `generation_config={"thinking_level": "medium", "max_output_tokens": 32_768}`
   - Validate via `FinGuardRiskAssessment.model_validate_json(it.output_text)`.
4. Implement `propose_actions(case, assessment, evidence_findings, pretriage)` with flat tool declarations (`prompts/function_declarations.json`):
   - **Escalation rule (`research.md` §3):** route to `gemini-4-neon` (`thinking_level: "high"`) if ANY of:
     - `assessment.band == "HIGH"`
     - any finding status is in `{"TAMPERED", "MISMATCH", "PHISHING_INDICATOR"}`
     - `case["segment"] == "SME"`
     - `pretriage.confidence < 0.7`
   - Otherwise route to `gemini-helium` (`thinking_level: "medium"`).
   - **Graceful fallback:** if `gemini-4-neon` raises a paid-tier, permission, or quota error, retry once on `gemini-helium`, log the fallback reason, and record the **actual** `model_used` (e.g., `gemini-helium (fallback from gemini-4-neon)`).
   - Parse flat `function_call` steps (`step.id`, `step.name`, `step.arguments`). If the model calls a tool and a follow-up turn is needed, return `function_result` steps referencing `call_id=step.id` and resend identical `system_instruction`, `tools`, and `generation_config`.
   - Enforce HITL policy rules from `data/policy_rules.md`:
     - `freeze_card` and `initiate_chargeback`: **always** `requires_approval = True`.
     - `auto_resolve`: auto-executable **only** when `assessment.band == "LOW"` and `assessment.score <= 25`; otherwise `requires_approval = True`.
     - `escalate_to_analyst`: `requires_approval = True` (analyst confirms handoff).
     - `generate_case_brief`: generates auditor-ready brief referencing exact `TXN-*`, IST timestamps, and `RULE-*` IDs.
5. Implement `answer_qa(case, assessment, question, recent_txns)` using `gemini-helium`:
   - Grounded strictly in the prompt-safe case, recent history, evidence findings, and risk assessment.
6. Track and return `models_used` (`{"pretriage": ..., "assessment": ..., "actions": ..., "fallback_triggered": bool, "fallback_reason": ...}`) and per-step/total `latency_ms` on every triage response.
7. Add clear `MOCK_MODE=1` branch (only for offline UI development; returns visibly tagged mock payloads). Live mode (`MOCK_MODE=0`, default) never returns hardcoded data.
8. Wire FastAPI endpoints in `main.py`:
   - `POST /api/cases/{case_id}/triage` (runs `pretriage → assess → propose_actions`; stores latest result in memory; auto-executes `auto_resolve` only if `score <= 25` and writes an IST audit entry)
   - `POST /api/cases/{case_id}/actions/approve` (accepts `approve` or `reject`, executes simulated banking action, appends IST-timestamped entry + case brief to in-memory audit log)
   - `POST /api/cases/{case_id}/qa` (runs `answer_qa` with `gemini-helium`)
9. Write `smoke_test.py`:
   - Uses FastAPI `TestClient` (via `httpx`) to test `/health`, `/api/cases`, `/api/cases/CASE-001`, `/evidence/*`, custom upload validation, and (when `MOCK_MODE=1`) offline triage/approval/Q&A flow.
   - With `--live-gemini`, verifies a real `client.interactions.create` call (structured JSON on `gemini-helium`, plus optional Neon availability probe reporting whether paid-tier Neon succeeds or triggers fallback).

**Verification commands:**
```bash
# Load local .env safely in shell for local test without printing the key
set -a && source .env && set +a
MOCK_MODE=0 python smoke_test.py --live-gemini
# With uvicorn running locally in live mode (MOCK_MODE=0):
curl -s -X POST localhost:8080/api/cases/CASE-001/triage | python3 -m json.tool | head -n 60
# Expect: HIGH, TAMPERED, RULE-EVID-01, escalate_to_analyst, models_used populated
curl -s -X POST localhost:8080/api/cases/CASE-007/triage | python3 -m json.tool | head -n 45
# Expect: LOW (<=25), RULE-FP-01, auto_resolve
curl -s -X POST localhost:8080/api/cases/CASE-009/triage | python3 -m json.tool | head -n 45
# Expect: HIGH, PHISHING_INDICATOR, RULE-UPI-01, initiate_chargeback
curl -s -X POST localhost:8080/api/cases/CASE-001/qa -H 'Content-Type: application/json' \
  -d '{"question":"Compare the receipt evidence against the bank ledger"}' | python3 -m json.tool
```

**Done when:** `smoke_test.py --live-gemini` passes, all three hero cases (`CASE-001`, `CASE-007`, `CASE-009`) return real Gemini-generated assessments matching the expected risk bands/findings, Q&A cites ₹4,850 vs ₹48,500 and `TXN-20001`, and `models_used` honestly reports whether `gemini-4-neon` ran or fell back to `gemini-helium`.

**Fallback:** If `gemini-4-neon` is unavailable on the key's tier or unstable, keep automatic fallback to `gemini-helium` active (or set `GEMINI_MODEL_ORCHESTRATOR=gemini-helium`) and surface that transparently in `models_used` and the UI. If structured output parsing fails, check against `finguard-sprint-kit/app/gemini_service.py` while keeping `google-genai >= 3.8.0` Interactions syntax.

**Commit message:** `Add Gemini 4 multi-model triage service, HITL tools, and smoke tests`

---

## Phase 3: First live Cloud Run deploy (before 1:00 PM IST)

**Goal:** Get a live public HTTPS Cloud Run URL serving `/health` and real `CASE-001` triage **before 1:00 PM IST**, even before the dashboard UI is finished.

> **Project target note:** Per approved `research.md` §4, the active GCP target is **`gemini-sprints26hyd-1306`** (account `devstar1306@gcplab.me`, region `asia-south1`, Secret Manager secret `gemini-api-key`). This supersedes the earlier `finguard-gemini-sprint` placeholder.

### Mandatory `gcloud` 4-step deploy plan (per `gcloud` skill)

- **Step 1 — Syntax Validation via `gcloud help <leaf_command>`:**
  Validate leaf commands before running:
  - `gcloud help run deploy` *(validated 28 Dec 2026 during research: supports positional `SERVICE`, `--source=.`, `--region`, `--project`, `--no-invoker-iam-check`, `--allow-unauthenticated`, `--set-env-vars`, `--set-secrets`, `--quiet`)*
  - `gcloud help run services describe`
  - `gcloud help logging read`
- **Step 2 — Parameter Verification:**
  - Required/explicit scoping flags: service `finguard-ai`, `--source=.`, `--region=asia-south1`, `--project=gemini-sprints26hyd-1306`, `--quiet`.
  - Runtime config: `--set-env-vars=MOCK_MODE=0`, `--set-secrets=GEMINI_API_KEY=gemini-api-key:latest`.
  - Public access: `--no-invoker-iam-check` (recommended by `cloud-run-basics`; requires `roles/run.admin`). Validated fallback if IAM rejects: `--allow-unauthenticated`.
  - Dry-run check: `gcloud run deploy` does **not** support `--dry-run` or `--validate-only` (verified in `gcloud help run deploy`).
- **Step 3 — Dry-Run Command Proposal:**
  Not applicable for `gcloud run deploy` (no `--dry-run` / `--validate-only` flag). Run read-only pre-flight checks first (single command at a time, with data reduction flags, **no** secret value printed):
  ```bash
  CLOUDSDK_METRICS_REQUEST_ATTRIBUTION="agent-skills/1.0 (skill:cloud-run-basics)" gcloud auth list --format="table(account,status)"
  CLOUDSDK_METRICS_REQUEST_ATTRIBUTION="agent-skills/1.0 (skill:cloud-run-basics)" gcloud config list --format="yaml(core.account,core.project,run.region)"
  CLOUDSDK_METRICS_REQUEST_ATTRIBUTION="agent-skills/1.0 (skill:cloud-run-basics)" gcloud secrets list --project=gemini-sprints26hyd-1306 --limit=10 --format="table(name,createTime)"
  ```
- **Step 4 — Command Proposal & Authorization:**
  `gcloud run deploy` is **not** on the prohibited denylist. However, never modify IAM bindings (`roles/secretmanager.secretAccessor`, etc.), enable APIs, or delete resources autonomously — if deployment reports a missing IAM role, stop and ask Govardhan for explicit approval before changing IAM.

  Deploy command (terminal, active account `devstar1306@gcplab.me`):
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
  *(Fallback if `--no-invoker-iam-check` fails on IAM: replace with `--allow-unauthenticated`.)*

  *(Note: do not commit `CLOUDSDK_METRICS_REQUEST_ATTRIBUTION` into repo scripts/README; use it only on agent-executed terminal commands.)*

**Verification commands:**
```bash
gcloud run services describe finguard-ai \
  --region=asia-south1 \
  --project=gemini-sprints26hyd-1306 \
  --format="value(status.url)"
# Replace <PUBLIC_URL> with the printed URL:
curl -s <PUBLIC_URL>/health | python3 -m json.tool
curl -s -X POST <PUBLIC_URL>/api/cases/CASE-001/triage | python3 -m json.tool | head -n 60
```
If the build or startup fails, inspect logs:
```bash
gcloud logging read "resource.type=cloud_run_revision AND resource.labels.service_name=finguard-ai" \
  --project=gemini-sprints26hyd-1306 --limit=20 --quiet
```
Confirm: app binds `0.0.0.0:$PORT`, `.gcloudignore` excluded `.env`, and runtime service account has `roles/secretmanager.secretAccessor` on `gemini-api-key`.

**Done when:** Public HTTPS `<PUBLIC_URL>/health` returns HTTP 200 with `"mock_mode": false`, `"has_gemini_api_key": true`, `"cases_loaded": 12`, and `POST <PUBLIC_URL>/api/cases/CASE-001/triage` completes live from Gemini with `TAMPERED` and `HIGH` risk.

**Fallback:** If `Dockerfile` build hits issues, verify local `uvicorn` on `0.0.0.0:8080` first or switch to Cloud Buildpacks / `finguard-sprint-kit/app/Dockerfile`. If `gemini-4-neon` fails on Cloud Run, confirm fallback to `gemini-helium` succeeded and record the live URL.

**Commit message:** `Configure Cloud Run deployment for asia-south1` *(only if config files changed)*

---

## Phase 4: Analyst dashboard UI, redeploy, and live end-to-end test

**Goal:** A crisp, fintech-grade Vite + React + TypeScript + Tailwind dashboard (`frontend/`, compiled into `app/static/` via the multi-stage `Dockerfile`) deployed to the live Cloud Run URL and verified end-to-end on `CASE-001`, `CASE-007`, and `CASE-009`.

**Files to create/update:**
- `frontend/` (`package.json`, `vite.config.ts`, `tsconfig.json`, `index.html`, `src/**`)
- `app/main.py` (serves `frontend/dist/` locally or `app/static/` in Cloud Run at `GET /` and `GET /assets/{file_path:path}`)
- `Dockerfile` (2-stage `node:22-slim` -> `python:3.13-slim` compiling `frontend/dist/` into `app/static/`)

**Steps:**
1. Build and polish the React + Tailwind dashboard in `frontend/` with a responsive three-column light-first fintech layout:
   - **Header:** FinGuard AI branding, live status badge (`Live Gemini API` green when `mock_mode=false`; amber `MOCK MODE` if `true`), model-routing badges (`hydrogen` / `helium` / `neon` — highlighting which model ran and flagging any Neon → Helium fallback), and `+ Upload Custom Case` modal (multipart POST to `/api/cases/upload-custom`).
   - **Left column — Dispute Queue:** 12 cases with search and filter chips (`All`, `With Evidence`, `Card`, `UPI`, `SME / NEFT`), channel badge, Indian-formatted INR amount (highlighting claimed vs ledger discrepancies), and live risk-score pill.
   - **Center column — Investigation Workspace:**
     - Case header: title, account holder, segment, human-readable IST timestamp, ledger vs claimed INR highlight boxes (e.g. ₹4,850 vs ₹48,500), customer claim, `Run Gemini AI Triage` button with clear multi-step loading state (10–30s 3-model chain).
     - Multimodal Evidence Viewer: inline PNG preview with click-to-zoom lightbox modal, PDF viewer/open link, drag-and-drop/attach file option for custom cases.
     - Explainable 0–100 Risk Gauge (`LOW` green / `MEDIUM` amber / `HIGH` red), confidence, per-step `models_used` + latency breakdown.
     - Evidence Finding badges (`MATCH` / `MISMATCH` / `TAMPERED` / `PHISHING_INDICATOR`).
     - Policy Signal cards citing `RULE-*` IDs and score impact.
     - Collapsible Step-by-Step Reasoning Trace and recent account transaction history table.
   - **Right column — HITL Actions, Audit Log & Q&A Copilot:**
     - Proposed function-calling actions with plain-English titles, collapsible technical JSON parameter preview, and **Approve & Execute / Reject** buttons (clearly marking auto-executed `auto_resolve` when `score <= 25`).
     - Immutable (in-memory) IST-timestamped Audit Log showing executed/rejected actions and generated auditor-ready Case Briefs.
     - Grounded Analyst Q&A Copilot with quick prompt chips (e.g., *"Compare the receipt against the bank ledger"*, *"Why was this risk score assigned?"*, *"Which policy rules were triggered?"*).
2. Ensure zero secrets, zero ground-truth spoiler fields, zero hardcoded triage results, and clean error states (e.g., if a live call times out).
3. Run `cd frontend && npx tsc --noEmit && npm run build`, test locally against `MOCK_MODE=0` (or quickly verify layout with `MOCK_MODE=1` and confirm amber banner shows), then redeploy to Cloud Run using the **same Phase 3 command** (`--source=.`, `--region=asia-south1`, `--project=gemini-sprints26hyd-1306`, `--no-invoker-iam-check`, `--set-env-vars=MOCK_MODE=0`, `--set-secrets=GEMINI_API_KEY=gemini-api-key:latest`, `--quiet`). Cloud Build runs the 2-stage `Dockerfile`, builds `frontend/dist/`, and embeds it into `app/static/`.

**Verification commands:**
```bash
cd frontend && npx tsc --noEmit && npm run build
curl -s -o /dev/null -w '%{http_code} %{content_type}\n' <PUBLIC_URL>/
curl -s <PUBLIC_URL>/health | python3 -m json.tool
```
Manual live browser checks on `<PUBLIC_URL>` (Incognito window):
1. `CASE-001`: verify tampered receipt PNG + PDF bank statement display, live triage returns `HIGH` + `TAMPERED` + `RULE-EVID-01`, approve `escalate_to_analyst` / `generate_case_brief` and confirm IST audit entry appears.
2. `CASE-007`: verify hotel PNG displays, live triage drops to `LOW` (`<= 25`) + `RULE-FP-01` + `auto_resolve`.
3. `CASE-009`: verify UPI screenshot displays, live triage returns `HIGH` + `PHISHING_INDICATOR` + `RULE-UPI-01` + `initiate_chargeback`, approve or reject and inspect audit log.
4. Q&A Copilot: ask *"Compare the receipt evidence against the bank ledger"* on `CASE-001` and confirm grounded INR/TXN/rule citations.
5. Check model-routing badges accurately match `models_used`.

**Done when:** All 3 hero cases, HITL approval + audit log, Q&A copilot, and model-routing badges work end-to-end on the public Cloud Run URL with zero console errors and `MOCK_MODE=0`.

**Fallback:** If UI polish runs past ~60–90 minutes, keep the core Vite + React dashboard in `frontend/` and prioritize hero-case triage, HITL approval, Q&A copilot, and model-routing/latency badges.

**Commit message:** `Add analyst dashboard UI with HITL approvals and Q&A copilot`

---

## Phase 5: Polish, root README, screenshots, demo prep, public GitHub push

**Goal:** Submission-ready repository and live demo package matching `checklists/submission_checklist.md`.

**Files to create/update:**
- `README.md`
- `screenshots/case001_tampered.png`
- `screenshots/case007_false_positive.png`
- `screenshots/case009_upi_phishing.png`
- `checklists/submission_checklist.md` (tick verified items)

**Steps:**
1. Capture live Cloud Run screenshots (from Incognito) of `CASE-001`, `CASE-007`, and `CASE-009` into `screenshots/`.
2. Write root `README.md`:
   - Live public Cloud Run URL and GitHub URL at the top.
   - Problem statement, Indian card/UPI/SME focus, and synthetic-data disclaimer.
   - Mermaid architecture diagram (from `research.md` §5).
   - 3-tier Gemini 4 model-routing table (`gemini-4-hydrogen` / `gemini-helium` / `gemini-4-neon` + fallback behavior).
   - The 5 HITL function-calling tools and 10 policy rules summary.
   - API endpoint reference, local run instructions, and Cloud Run deploy command (`gemini-sprints26hyd-1306`, `asia-south1`, Secret Manager).
   - Embedded screenshots from `screenshots/`.
3. Check the public URL in Incognito and on a mobile browser; check `/health` still reports `"mock_mode": false` and `"has_gemini_api_key": true`.
4. Do a final clean run-through using `demo/demo_script_and_qa.md` (`CASE-001` → `CASE-007` → `CASE-009` → Q&A → model routing) and record a 60–90 second backup screen-capture video.
5. Verify **zero committed secrets** and **clean Govardhan-only git history**, then push to public GitHub repo `govardhan-morsu/finguard-ai-google-sprint`:
   ```bash
   git ls-files | grep -E '(^|/)\.env' && echo "ERROR: .env tracked!" || echo "secrets clean"
   git log --format='%h %an <%ae> | %s'
   git log --format='%B' | grep -i -E 'co-authored|generated with|claude|cursor|antigravity|bot' && echo "ERROR: trailer found!" || echo "authors clean"
   git remote -v
   # Add remote once created:
   # git remote add origin https://github.com/govardhan-morsu/finguard-ai-google-sprint.git
   # git push -u origin main
   ```
6. Draft/post LinkedIn or X showcase with `#GoogleCloud #GoogleDeepMind #GeminiBuildathon` (required for swag verification) and submit before **Tue 29 Dec 2026, 11:59 PM IST**.

**Done when:** Public GitHub repo renders `README.md` with Mermaid diagram, live URL, and screenshots; git history shows only `govardhan-morsu` with no secrets or AI trailers; Incognito demo works end-to-end; and backup video is recorded.

**Fallback:** If time is tight before submission, ship the minimal working `README.md` with the live URL + Mermaid diagram + 1 hero screenshot (`CASE-001`) first, then add remaining screenshots and video.

**Commit message:** `Add README, architecture diagram, and live demo screenshots`

---

## Suggested timeline (IST, Mon 28 Dec 2026)

| Time | Phase |
|---|---|
| After plan approval | Phase 1 (skeleton, ignore rules, prompts, Dockerfile) |
| Before 12:40 PM | Phase 2 (`gemini_service.py`, 5 HITL tools, `smoke_test.py`) |
| **Before 1:00 PM** | **Phase 3: first live Cloud Run deploy (`gemini-sprints26hyd-1306`)** |
| 2:00 – 3:30 PM | Phase 4 (analyst dashboard UI + redeploy + live E2E test) |
| 3:30 – 5:00 PM | Phase 5 (README, screenshots, demo video, public GitHub push) |

If a phase slips, trigger its fallback and protect the **1:00 PM IST** first live deploy.

---
**HUMAN REVIEW GATE:** Govardhan reviews and edits this file, then runs `/implement_plan ./plan.md` in a fresh Antigravity conversation.

---

# FinGuard AI v2.0 Extension — Phases 6–10: 3-Tier Persistence, Multi-User Privacy Gate, Data & Evidence Studio, and `/taste-design` Overhaul

> **Backup & Continuity Guarantee:** Before landing any v2.0 code changes, preserve the completed v1.0 hackathon submission (`0c43d32`) via immutable Git tag `v1.0.0` and branch `release/v1.0.0`, and leave the existing v1.0 production Cloud Run service **`finguard-ai`** (`https://finguard-ai-gxvdltse5a-el.a.run.app`) 100% untouched. All v2.0 infrastructure deploys to a separate Cloud Run service **`finguard-ai-v2`** in GCP project **`gdp-event-zrbwsy`** (`asia-south1`, active `gcloud` account **`morsu.gr000@gmail.com`**).

## v2.0 3-Tier System Architecture

```mermaid
flowchart LR
    subgraph Tier1["Tier 1 · Presentation (React 19 + Geist UI)"]
        UI1["Auth & Privacy Consent Gate<br/>(Sign-Up / Sign-In / 1-Click Demo)"]
        UI2["Triage Investigation Desk<br/>(Queue · Evidence · Risk · HITL · Q&A)"]
        UI3["Data & Evidence Studio<br/>(Prep Blueprint · CSV/JSON & Live Txns · Vault)"]
    end

    subgraph Tier2["Tier 2 · Application (Cloud Run: finguard-ai-v2)"]
        API["FastAPI Stateless Service<br/>PyJWT Auth · Anti-Leakage · Scope Isolation"]
        GEM["Gemini 4 Interactions Service<br/>google-genai >= 3.8.0"]
    end

    subgraph Tier3["Tier 3 · Persistent Data (gdp-event-zrbwsy · asia-south1)"]
        FS[("Cloud Firestore (Native)<br/>(default) in asia-south1<br/>baseline_* + users/{uid}/*")]
        GCS[("Cloud Storage Bucket<br/>gs://finguard-ai-v2-evidence-zrbwsy<br/>Private PNG / JPG / PDF blobs")]
        SM["Secret Manager<br/>gemini-api-key:latest · finguard-jwt-secret:latest"]
    end

    subgraph Models["Gemini 4 Multi-Model Routing"]
        M1["gemini-4-hydrogen (low)<br/>Stage 1 Pre-Triage"]
        M2["gemini-helium (medium)<br/>Stage 2 Multimodal + JSON Score + Q&A"]
        M3["gemini-4-neon (high)<br/>Stage 3 Escalated HITL Orchestrator"]
    end

    UI1 & UI2 & UI3 -->|HTTPS + Bearer JWT| API
    API <-->|Structured Docs| FS
    API <-->|Evidence Byte Streams| GCS
    SM -.->|Injected Env Secrets| API
    API --> GEM
    GEM --> M1 --> M2 --> M3
```

## Extended v2.0 Target File Additions

```text
finguard-ai-google-sprint/
├── DESIGN.md                  # Phase 6: /taste-design semantic design system ("Swiss Private Banking Desk")
├── requirements.txt           # Phase 7: adds google-cloud-firestore>=2.19.0, google-cloud-storage>=2.18.0, PyJWT>=2.9.0
├── app/
│   ├── privacy_policy.py      # Phase 7: Privacy Policy v2026.12-v2 & explicit Gemini AI training/verification disclosure
│   ├── auth.py                # Phase 7: PBKDF2-HMAC-SHA256 hashing, HS256 JWT bearer/query/cookie auth, consent gate check
│   ├── storage.py             # Phase 7: StorageBackend (FirestoreGCSBackend + SQLiteLocalBackend) + UserScopedStore
│   ├── schemas.py             # Phase 8: Auth, PrivacyPolicy, TransactionStudio, EvidenceVault, DisputeCase v2 models
│   ├── data_store.py          # Phase 8: Compatibility bridge & prompt-safe anti-leakage helpers
│   ├── gemini_service.py      # Phase 8: Reads evidence bytes directly from GCS/SQLite UserScopedStore for multimodal calls
│   └── main.py                # Phase 8: Mounts Auth, Privacy, Transactions Studio, Evidence Vault, Cases, & Reset APIs
├── frontend/src/
│   ├── components/
│   │   ├── AuthConsentGate.tsx    # Phase 9: Asymmetric split entry + mandatory Privacy Policy & AI Consent checkbox
│   │   ├── PrivacyPolicyModal.tsx # Phase 9: Full readable Privacy Policy & AI Data Terms modal
│   │   └── DataEvidenceStudio.tsx # Phase 9: 3-zone Prep Blueprint, Live CSV/JSON/Single Ledger, & Evidence Vault Composer
│   └── ...                        # Phase 9: Upgraded Header + 3-column Triage Desk in Geist + Geist Mono + Veridian #0F766E
└── smoke_test.py              # Phase 8: Multi-user isolation, privacy consent enforcement, studio ingestion, & --live-gemini
```

---

## Phase 6: Git `v1.0.0` Tag & `release/v1.0.0` Preservation + `DESIGN.md` Semantic Design System (`/taste-design`)

**Goal:** Lock the working `v1.0.0` submission commit (`0c43d32`) safely in Git before any v2 edits land, and establish `DESIGN.md` at the repository root as the single visual source of truth following `.agents/skills/taste-design/SKILL.md` and `.agents/skills/gemini-frontend-design/SKILL.md`.

**Files to create/update:**
- Git refs: `v1.0.0` tag and `release/v1.0.0` backup branch on `0c43d32`
- `DESIGN.md` (new at repo root)
- `plan.md` (this Phases 6–10 architectural roadmap)

**Steps:**
1. Snapshot `0c43d32` prior to modifying application code:
   ```bash
   git tag -a v1.0.0 0c43d32 -m "FinGuard AI v1.0.0 baseline submission"
   git branch release/v1.0.0 0c43d32
   git push origin v1.0.0 release/v1.0.0
   ```
   Verify Cloud Run `finguard-ai` (`https://finguard-ai-gxvdltse5a-el.a.run.app/health`) remains live and unmodified.
2. Author `DESIGN.md` encoding the **Swiss Private Banking Desk** semantic design system:
   - **Atmosphere:** Density `7/10`, Variance `6/10`, Motion `5/10` — daylight institutional clarity, crisp `1px` hairlines (`#E4E4E7`), zero nested card cages, immediate workspace opening without marketing hero banners.
   - **Color Calibration:** Alabaster Canvas (`#FAFAFA`), Pure Ledger Sheet (`#FFFFFF`), Warm Stone Tint (`#F4F4F5`), Charcoal Ink (`#18181B`, never `#000000`), Muted Graphite (`#52525B` / `#71717A`, WCAG AA `>= 4.5:1`), and **single brand accent** Veridian Teal (`#0F766E`, hover `#115E59`, wash `#F0FDFA`, border `#99F6E4`, saturation `< 80%`). Semantic data-only status tokens strictly restricted to data cells (`#15803D` Low, `#B45309` Medium, `#BE123C` High). Zero Indigo/purple/neon glows.
   - **Typography:** `Geist` (display & UI prose, `-0.025em` display tracking, sentence-case labels, `<= 65ch` prose, 3-size body discipline + 1 compact table step) paired with `Geist Mono` (`tabular-nums` mandatory on all INR amounts, `0–100` scores, latencies, `CASE-*`/`TXN-*`/`ACC-*`/`RULE-*` IDs, SHA-256 prefixes, and IST timestamps). `Inter` and all serif fonts strictly banned.
   - **Component, Layout, Motion, & Anti-Pattern Specs:** Tactile `-1px` active button press, non-button segmented mode/filter switches, exact-dimension skeletal shimmers, `180ms cubic-bezier(0.22, 1, 0.36, 1)` explicit property transitions (never `transition: all`), `@media (prefers-reduced-motion: reduce)`, and zero emojis anywhere.

**Verification commands:**
```bash
git tag -l "v1.0.0"
git branch --list "release/v1.0.0"
test -f DESIGN.md && wc -l DESIGN.md plan.md
```

**Done when:** `v1.0.0` and `release/v1.0.0` point cleanly to `0c43d32`, `DESIGN.md` defines all 7 semantic sections with exact hex/type/motion rules and zero banned patterns, and `plan.md` documents Phases 6–10 while preserving Phases 1–5 verbatim.

**Fallback:** If remote push of `v1.0.0` is deferred until final integration, verify local tag `git rev-parse v1.0.0` equals `0c43d32` before staging any v2 commits.

**Commit message:** `Add DESIGN.md semantic design system and Phases 6-10 v2 plan`

---

## Phase 7: 3-Tier Persistence Layer, Multi-User Auth, & Mandatory Privacy Policy / AI Consent Gate

**Goal:** Implement true stateless multi-user persistence across **Cloud Firestore** (`(default)` Native database in `asia-south1` under `gdp-event-zrbwsy`) + **Cloud Storage** (`gs://finguard-ai-v2-evidence-zrbwsy` private multimodal blobs) with automatic offline **SQLite + local disk** parity, secured by `PyJWT` + `PBKDF2-HMAC-SHA256` authentication and a mandatory pre-signup Privacy Policy & AI Model Training/Verification Consent Gate.

**Files to create/update:**
- `requirements.txt`
- `app/privacy_policy.py`
- `app/auth.py`
- `app/storage.py`

**Steps:**
1. Update `requirements.txt` with official GCP 3-tier persistence and stateless JWT packages (keeping stdlib `hashlib.pbkdf2_hmac` for compiler-free Docker builds):
   - `google-cloud-firestore>=2.19.0`, `google-cloud-storage>=2.18.0`, `PyJWT>=2.9.0` alongside `fastapi`, `uvicorn[standard]`, `pydantic>=2.0`, `google-genai>=3.8.0`, `python-multipart`, `httpx`.
2. Implement `app/privacy_policy.py` (`PRIVACY_POLICY_VERSION = "2026.12-v2"`):
   - Exposes structured policy metadata (`version`, `effective_date`, `title`, `summary_points`, `sections`, `consent_checkbox_label`) for `GET /api/auth/privacy-policy`.
   - Explicitly discloses that user-uploaded test transactions, dispute claims, and multimodal PNG/JPG/PDF evidence files are transmitted to Google Gemini AI models (`gemini-4-hydrogen`, `gemini-helium`, `gemini-4-neon`) for fraud verification, risk scoring, grounded Q&A, and AI model training, evaluation, and quality improvement purposes.
   - Includes the synthetic/authorized test-data covenant (no live unredacted PAN/CVV/Aadhaar secrets) and per-user workspace isolation & reset rights.
3. Implement `app/auth.py`:
   - Password hashing via `hashlib.pbkdf2_hmac("sha256", password, salt, 310_000)` verified with `hmac.compare_digest`.
   - HS256 JWT issuance and verification (`FINGUARD_JWT_SECRET` in production Secret Manager; safe local dev fallback with startup warning) resolved from `Authorization: Bearer <token>`, `?token=` query parameter (for inline `<img>`, PDF previews, and template downloads), or HTTP-only session cookie.
   - Strict consent enforcement: both `signup` and 1-click `demo` session creation reject requests with `HTTP 400` unless `privacy_consent_accepted == True` and `privacy_policy_version == PRIVACY_POLICY_VERSION`, persisting `privacy_consented_at_ist` on the user record.
4. Implement `app/storage.py` with `StorageBackend` + `UserScopedStore`:
   - **`FirestoreGCSBackend` (Cloud Run production):** Idempotently seeds `baseline_transactions` (`304`), `baseline_cases` (`12`), and `baseline_evidences` (`6`) in chunked `WriteBatch` commits (`<= 400` ops) guarded by `system_meta/seed_v2`. Isolates per-user state under `users/{user_id}/{transactions,evidences,cases,triage_runs,audit_logs,qa_messages}` and stores private evidence blobs at `gs://finguard-ai-v2-evidence-zrbwsy/users/{user_id}/evidence/{filename}` (`GCS_EVIDENCE_BUCKET=finguard-ai-v2-evidence-zrbwsy`).
   - **`SQLiteLocalBackend` (Local dev & CI smoke tests):** Full schema and behavioral parity in `.local_data/finguard_v2.db` (WAL mode) + `uploads/{user_id}/` when `STORAGE_BACKEND=sqlite` or offline.
   - **`UserScopedStore`:** Merges baseline + user-uploaded records according to `scope` (`all` | `custom` | `baseline`), preserves the strict prompt anti-leakage filter (`get_prompt_safe_case`), and streams raw evidence bytes (`read_evidence_bytes`) directly to Gemini 4 multimodal verification.

**Verification commands:**
```bash
source .venv/bin/activate && pip install -r requirements.txt
STORAGE_BACKEND=sqlite python3 -c "from app.storage import create_storage_backend; b = create_storage_backend(); print(b.backend_name)"
```

**Done when:** Both `SQLiteLocalBackend` and `FirestoreGCSBackend` implement the full `StorageBackend` contract, baseline `12` cases / `304` transactions / `6` evidences seed idempotently, and `auth.py` enforces PBKDF2-HMAC-SHA256 + JWT + mandatory Privacy Policy consent.

**Fallback:** If Firestore/GCS credentials are absent in a local shell, `STORAGE_BACKEND=auto` seamlessly falls back to `SQLiteLocalBackend` without crashing startup, while Cloud Run explicitly pins `STORAGE_BACKEND=firestore`.

**Commit message:** `Add 3-tier Firestore/GCS and SQLite storage backends with JWT auth and privacy consent`

---

## Phase 8: Data & Evidence Studio Backend APIs, Ledger-Linked Disputes, & Multi-User Smoke Suite

**Goal:** Expose authenticated REST APIs for the Data & Evidence Studio (CSV/JSON bulk transaction ingestion, real-time single transaction entry, downloadable templates, multi-file Evidence Vault, ledger-linked dispute creation, attaching evidence to existing cases, persisted Q&A history, and per-user workspace reset) while upgrading `gemini_service.py` and `smoke_test.py`.

**Files to create/update:**
- `app/schemas.py`
- `app/data_store.py`
- `app/gemini_service.py`
- `app/main.py`
- `smoke_test.py`

**Steps:**
1. Extend `app/schemas.py` with Pydantic v2 schemas for Auth & Privacy (`PrivacyPolicyResponse`, `SignupRequest`, `LoginRequest`, `DemoSessionRequest`, `UserProfile`, `AuthTokenResponse`), Transactions Studio (`TransactionCreateRequest`, `TransactionRecord`, `TransactionBulkUploadResponse`), Evidence Vault (`EvidenceRecord`), and Dispute Management (`CreateDisputeCaseRequest`, `AttachEvidenceRequest`, `QAMessageRecord`).
2. Update `app/gemini_service.py` so `_build_multimodal_evidence_blocks` reads `(bytes, mime_type)` via `data_store.read_evidence_bytes(filename)` first (supporting GCS blobs and SQLite local user uploads seamlessly across PNG, JPEG, and PDF) while preserving exact Gemini 4 model routing (`gemini-4-hydrogen` -> `gemini-helium` -> `gemini-4-neon` + fallback), thinking levels, HITL policy rules, and anti-leakage guarantees.
3. Wire all v2 endpoints in `app/main.py`:
   - Public health check `GET /health` reporting `version: "2.0.0"`, `db_backend`, `gcs_bucket_configured`, `mock_mode`, `has_gemini_api_key`, `model_routing`, `cases_loaded`, and `transactions_loaded`.
   - Auth & Privacy: `GET /api/auth/privacy-policy`, `POST /api/auth/signup`, `POST /api/auth/login`, `POST /api/auth/demo`, `GET /api/auth/me`, `POST /api/auth/logout`, and `POST /api/workspace/reset`.
   - Transactions Studio: `GET /api/transactions`, `POST /api/transactions` (real-time single transaction entry), `POST /api/transactions/upload` (bulk `.csv` / `.json` validation & import up to 500 rows), and `GET /api/transactions/templates/{fmt}` (`csv` | `json`).
   - Evidence Vault: `GET /api/evidences`, `POST /api/evidences/upload` (multi-file PNG/JPG/JPEG/PDF `<= 10 MB` with SHA-256 digest), and authenticated/baseline `GET /evidence/{filename}`.
   - Dispute Cases & Investigation: `GET /api/cases` (`scope=all|custom|baseline`), `POST /api/cases` (ledger-linked dispute creation using real `primary_txn_id` + `related_txn_ids` + vault `evidence_filenames`), `POST /api/cases/{case_id}/evidences` (attach extra evidence to any case), `POST /api/cases/upload-custom`, `GET /api/cases/{case_id}` (including persisted `qa_history` and `audit_log`), `POST /api/cases/{case_id}/triage`, `POST /api/cases/{case_id}/actions/approve`, and `POST /api/cases/{case_id}/qa`.
4. Expand `smoke_test.py` to verify:
   - Public `/health` contract (`v2.0.0`).
   - Mandatory Privacy Policy gate (`HTTP 400` when `privacy_consent_accepted=False`, `HTTP 200` + JWT when `True`).
   - Multi-user data isolation: User A imports CSV transactions, records a live transaction, uploads PNG evidence to the Vault, raises a ledger-linked dispute, runs triage, approves an HITL action, and logs Q&A; User B starts an isolated Demo Workspace and observes clean baseline data with zero cross-tenant leakage.
   - Attaching new evidence to an existing case + per-user `POST /api/workspace/reset`.
   - `--live-gemini` real Gemini 4 API verification.

**Verification commands:**
```bash
source .venv/bin/activate
MOCK_MODE=1 STORAGE_BACKEND=sqlite python smoke_test.py
set -a && source .env && set +a
MOCK_MODE=0 STORAGE_BACKEND=sqlite python smoke_test.py --live-gemini
```

**Done when:** `smoke_test.py` passes both offline multi-user persistence/isolation checks and `--live-gemini` multi-model verification with zero regressions on `CASE-001`, `CASE-007`, and `CASE-009`.

**Fallback:** Keep `POST /api/cases/upload-custom` backward-compatible alongside the new 2-step Studio Vault + `POST /api/cases` workflow so quick modal uploads from the Triage Desk also persist cleanly.

**Commit message:** `Wire v2 Data & Evidence Studio APIs, GCS multimodal streaming, and multi-user smoke tests`

---

## Phase 9: Frontend `/taste-design` Overhaul, Auth/Privacy Gate, & 3-Zone Data & Evidence Studio

**Goal:** Rebuild the React + TypeScript + Tailwind analyst interface in `frontend/` strictly to `DESIGN.md` (`Geist` + `Geist Mono`, Veridian Teal `#0F766E`, Zinc neutrals, `1px` hairlines, zero Indigo/purple, zero `transition-all`, zero emojis), adding `AuthConsentGate`, `PrivacyPolicyModal`, the 3-zone `DataEvidenceStudio`, and an upgraded 3-column Triage Command Center.

**Files to create/update:**
- `frontend/index.html`
- `frontend/src/index.css`
- `frontend/src/types.ts`
- `frontend/src/api.ts`
- `frontend/src/App.tsx`
- `frontend/src/components/AuthConsentGate.tsx`
- `frontend/src/components/PrivacyPolicyModal.tsx`
- `frontend/src/components/DataEvidenceStudio.tsx`
- `frontend/src/components/{Header,CaseQueue,CaseHeaderCard,EvidenceViewer,RiskAssessmentPanel,TransactionHistoryTable,RightColumnTabs,ActionAuditPanel,QACopilotPanel,UploadCaseModal}.tsx`

**Steps:**
1. Configure `Geist` (`400..700`) and `Geist Mono` (`400..600`) in `frontend/index.html` via `<link rel="preconnect">`, and define semantic CSS custom properties, `tabular-nums` helpers, explicit transition utilities, skeletal shimmer keyframes, and `@media (prefers-reduced-motion: reduce)` rules in `frontend/src/index.css`.
2. Update `frontend/src/types.ts` and `frontend/src/api.ts` for JWT bearer storage (`finguard_v2_token`), `401` session expiry reset, `withAuthToken(url)` media/template URL helper, Auth/Privacy calls, Data Scope filtering (`all` | `custom` | `baseline`), Studio transaction/evidence/case endpoints, and persisted `qa_history`.
3. Build `AuthConsentGate.tsx` and `PrivacyPolicyModal.tsx`:
   - Asymmetric `7:5` editorial split on `#FAFAFA` (`min-h-[100dvh]`, zero `< 13px` text above the fold, zero eyebrow kickers above `<h1>`).
   - Segmented mode switch (`Instant Demo Workspace` | `Create Account` | `Sign In`) with mandatory Privacy Policy & Gemini AI training/verification consent checkbox and full policy reader modal gating signup and demo launch.
4. Build `DataEvidenceStudio.tsx` with 3 interactive zones:
   - **Zone 1 — Preparation Blueprint & Scenario Seeders:** Field specification, `RULE-*` cross-verification guide (`RULE-EVID-01`, `RULE-EVID-02`, `RULE-VEL-01`, `RULE-GEO-01`, `RULE-UPI-01`, `RULE-FP-01`), CSV/JSON template downloads, and 1-click live test scenario presets (*Altered Restaurant Invoice*, *UPI Mule Burst*, *Legitimate Corporate Hotel*).
   - **Zone 2 — Live Transaction Ledger:** Drag-and-drop `.csv` / `.json` bulk uploader + inline real-time transaction entry form + searchable `Geist Mono` `tabular-nums` ledger with 1-click `Dispute this txn` handoff.
   - **Zone 3 — Multi-File Evidence Vault & Dispute Composer:** Multi-file PNG/JPG/PDF uploader (`<= 10 MB`, SHA-256 prefix, preview) + Ledger-Linked Dispute Request form (`Primary transaction`, `Related transactions`, `Claimed amount`, `Customer claim`) opening newly created disputes directly in the Triage Desk.
5. Overhaul `Header.tsx` (single-line masthead with `Triage Desk` | `Data & Evidence Studio` switch, `Data scope` selector, DB/Gemini status, `Reset workspace`, and `Sign out`) and all 3-column Triage Command Center components (`EvidenceViewer.tsx` gains inline `+ Attach evidence` onto existing cases; `QACopilotPanel.tsx` renders persisted `qa_history`).

**Verification commands:**
```bash
cd frontend && npm run typecheck && npm run build
grep -rn "indigo-" frontend/src/ && echo "FAIL: indigo found" || echo "PASS: zero indigo"
grep -rn "transition-all" frontend/src/ && echo "FAIL: transition-all found" || echo "PASS: explicit transitions"
```

**Done when:** `npm run typecheck` and `npm run build` succeed with zero errors, `frontend/src/` has zero `indigo-*` classes, zero `transition-all`, and zero emojis, and both desktop and `390x844` mobile layouts adhere strictly to `DESIGN.md`.

**Fallback:** If a complex interactive preset encounters edge cases, prioritize core CSV/JSON upload, single live transaction entry, multi-file Evidence Vault upload, and ledger-linked dispute submission.

**Commit message:** `Implement Swiss Private Banking Desk UI, Auth/Privacy Consent Gate, and Data & Evidence Studio`

---

## Phase 10: Separate Cloud Run Deployment (`finguard-ai-v2`), E2E Verification, Dual-URL `README.md`, & `v2.0.0` Tag

**Goal:** Provision/verify Tier-3 GCP resources under active `gcloud` account **`morsu.gr000@gmail.com`** and deploy FinGuard AI v2.0 to a **separate** Cloud Run service **`finguard-ai-v2`** in **`gdp-event-zrbwsy`** (`asia-south1`) — keeping the original v1 baseline `finguard-ai` (`v1.0.0`) completely live and untouched as a submission backup — then verify multi-user Firestore + GCS + live Gemini 4 execution end-to-end, update `README.md` with both live URLs, and tag `v2.0.0`.

**Files to create/update:**
- `.gitignore` & `.gcloudignore` (exclude `.local_data/`, `*.db`, `uploads/`, `.env`)
- `Dockerfile` (verify multi-stage `node:22-slim` -> `python:3.13-slim` includes new `app/*.py` modules and non-root `appuser` writable `/tmp` if needed)
- `README.md` (document v2.0 primary Cloud Run URL + v1.0 backup Cloud Run URL, 3-tier Firestore/GCS architecture, Privacy Consent Gate, and Data & Evidence Studio)
- `screenshots/v2_*` (fresh desktop & mobile captures of Auth Consent Gate, Data & Evidence Studio, and Triage Desk)

### Mandatory `gcloud` 4-Step Validation & Deployment Plan (per `gcloud` & `cloud-run-basics` skills)

- **Step 1 — Syntax Validation via `gcloud help <leaf_command>`:**
  Validate leaf commands prior to execution:
  - `gcloud help firestore databases list` & `gcloud help firestore databases create`
  - `gcloud help storage buckets list` & `gcloud help storage buckets create`
  - `gcloud help secrets list` & `gcloud help secrets create`
  - `gcloud help run deploy`, `gcloud help run services describe`, & `gcloud help logging read`
- **Step 2 — Parameter & Dry-Run Verification:**
  - Active `gcloud` account: `--account=morsu.gr000@gmail.com` (never switch active account away from `morsu.gr000@gmail.com`).
  - Target project: `--project=gdp-event-zrbwsy`, location/region: `asia-south1`, non-interactive `--quiet`.
  - Dry-run availability check: `firestore databases create`, `storage buckets create`, `secrets create`, and `run deploy` do **not** support `--dry-run` or `--validate-only`.
- **Step 3 — Read-Only Discovery Pre-Flight (Single command per call, explicit data reduction):**
  ```bash
  gcloud firestore databases list --project=gdp-event-zrbwsy --account=morsu.gr000@gmail.com --limit=5 --format="json(name,locationId,type)" --quiet
  gcloud storage buckets list --project=gdp-event-zrbwsy --account=morsu.gr000@gmail.com --limit=10 --format="json(name,location)" --quiet
  gcloud secrets list --project=gdp-event-zrbwsy --account=morsu.gr000@gmail.com --limit=10 --format="table(name,createTime)" --quiet
  gcloud run services list --project=gdp-event-zrbwsy --account=morsu.gr000@gmail.com --region=asia-south1 --limit=10 --format="table(metadata.name,status.url)" --quiet
  ```
- **Step 4 — Provisioning & Separate Service Deployment (Respecting Denylist Guardrails):**
  > **Safety Guardrail:** Never autonomously enable disabled GCP APIs (`gcloud services enable`), delete resources, or modify IAM policy bindings (`add-iam-policy-binding`). If pre-flight or deployment indicates a disabled API or missing runtime service account role (`roles/datastore.user`, `roles/storage.objectAdmin`, `roles/secretmanager.secretAccessor`), pause and request explicit confirmation from Govardhan.

  1. Create Firestore `(default)` Native database in `asia-south1` under `gdp-event-zrbwsy` (only if absent in Step 3):
     ```bash
     gcloud firestore databases create --database="(default)" --location=asia-south1 --type=firestore-native --project=gdp-event-zrbwsy --account=morsu.gr000@gmail.com --quiet
     ```
  2. Create private GCS evidence bucket `gs://finguard-ai-v2-evidence-zrbwsy` (only if absent in Step 3):
     ```bash
     gcloud storage buckets create gs://finguard-ai-v2-evidence-zrbwsy --location=asia-south1 --uniform-bucket-level-access --public-access-prevention --project=gdp-event-zrbwsy --account=morsu.gr000@gmail.com --quiet
     ```
  3. Create `finguard-jwt-secret` in Secret Manager in `gdp-event-zrbwsy` from an ephemeral 256-bit random file (only if absent in Step 3; `gemini-api-key` already exists in `gdp-event-zrbwsy`; delete `/tmp/fg_jwt_secret.txt` immediately and never print the secret):
     ```bash
     gcloud secrets create finguard-jwt-secret --data-file=/tmp/fg_jwt_secret.txt --project=gdp-event-zrbwsy --account=morsu.gr000@gmail.com --quiet
     ```
  4. Deploy **new** Cloud Run service **`finguard-ai-v2`** in `gdp-event-zrbwsy` (leaving **`finguard-ai`** v1 baseline untouched):
     ```bash
     gcloud run deploy finguard-ai-v2 \
       --source=. \
       --region=asia-south1 \
       --project=gdp-event-zrbwsy \
       --account=morsu.gr000@gmail.com \
       --no-invoker-iam-check \
       --set-env-vars=MOCK_MODE=0,STORAGE_BACKEND=firestore,GOOGLE_CLOUD_PROJECT=gdp-event-zrbwsy,GCS_EVIDENCE_BUCKET=finguard-ai-v2-evidence-zrbwsy \
       --set-secrets=GEMINI_API_KEY=gemini-api-key:latest,FINGUARD_JWT_SECRET=finguard-jwt-secret:latest \
       --quiet
     ```
     *(Fallback if `--no-invoker-iam-check` is rejected by org/IAM policy: substitute `--allow-unauthenticated`.)*

**Verification commands:**
```bash
# 1. Confirm v1 backup service remains 100% untouched and healthy:
curl -s https://finguard-ai-gxvdltse5a-el.a.run.app/health | python3 -m json.tool

# 2. Retrieve v2 service URL in gdp-event-zrbwsy and verify Firestore + Live Gemini health:
gcloud run services describe finguard-ai-v2 \
  --region=asia-south1 \
  --project=gdp-event-zrbwsy \
  --account=morsu.gr000@gmail.com \
  --format="value(status.url)" --quiet
curl -s <FINGUARD_V2_URL>/health | python3 -m json.tool
# Expect: "version": "2.0.0", "mock_mode": false, "has_gemini_api_key": true, "db_backend": "firestore", "gcs_bucket_configured": true

# 3. Verify secrets & Git authorship hygiene before tagging v2.0.0:
git ls-files | grep -E '(^|/)\.env|\.db$' && echo "ERROR: tracked secret/db!" || echo "clean"
git log -n 8 --format='%h %an <%ae> | %s'
git tag -a v2.0.0 -m "FinGuard AI v2.0.0 — 3-tier Firestore/GCS persistence, Privacy Gate, Data Studio, and Swiss Private Banking UI"
```

**Done when:**
1. Backup v1 URL (`https://finguard-ai-gxvdltse5a-el.a.run.app/health`) still returns HTTP 200 untouched.
2. Live `<FINGUARD_V2_URL>/health` reports `version: "2.0.0"`, `db_backend: "firestore"`, `gcs_bucket_configured: true`, and `mock_mode: false`.
3. End-to-end browser verification on `<FINGUARD_V2_URL>` (desktop + `390x844` mobile) confirms: unconsented signup blocked -> Privacy Policy modal & consent accepted -> CSV/live transaction added in Studio -> PNG/PDF uploaded to GCS Evidence Vault -> ledger-linked dispute created -> live Gemini 4 triage, HITL approval, and Q&A persisted across hard browser refresh -> second Demo user sees isolated baseline without User 1's custom records.
4. `README.md` documents both `finguard-ai-v2` (primary) and `finguard-ai` (`v1.0.0` backup), and Git tag `v2.0.0` is pushed cleanly under `govardhan-morsu` authorship with zero secrets or AI trailers.

**Fallback:** If Cloud Firestore or GCS IAM bindings require manual owner action that cannot be completed immediately, deploy `finguard-ai-v2` with `STORAGE_BACKEND=sqlite` as an interim revision while awaiting IAM approval, then re-deploy with `STORAGE_BACKEND=firestore` once granted — never altering `finguard-ai` (`v1.0.0`).

**Commit message:** `Deploy finguard-ai-v2 3-tier service, update dual-URL README, and add v2 screenshots`

---

## v2.0 Execution Wave Summary

| Phase | Focus | Primary Deliverables | Backup Impact |
|---|---|---|---|
| **Phase 6** | Snapshot & Semantic Design | `v1.0.0` tag + `release/v1.0.0` branch on `0c43d32`, `DESIGN.md`, `plan.md` Phases 6–10 | Locks `v1.0.0` untouched |
| **Phase 7** | 3-Tier Storage & Auth/Consent | `app/privacy_policy.py`, `app/auth.py`, `app/storage.py` (Firestore + GCS + SQLite parity) | Zero impact on `finguard-ai` |
| **Phase 8** | Data & Evidence Studio APIs | `app/schemas.py`, `app/main.py`, `app/gemini_service.py`, `smoke_test.py` | Zero impact on `finguard-ai` |
| **Phase 9** | `/taste-design` UI Overhaul | `AuthConsentGate`, `PrivacyPolicyModal`, `DataEvidenceStudio`, `Geist` + `#0F766E` Triage Desk | Zero impact on `finguard-ai` |
| **Phase 10** | Cloud Run `finguard-ai-v2` & Release | Firestore + GCS + `finguard-jwt-secret` + `finguard-ai-v2` live URL + `README.md` + `v2.0.0` tag | Keeps `finguard-ai` (`v1.0.0`) live in parallel |
