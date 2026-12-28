# FinGuard AI — research.md (RPI Phase 1: Research)

> Gemini 4 Sprints – Hyderabad Edition · Finance theme · Mon 28 Dec 2026
> Status: **awaiting HUMAN REVIEW**. Do not start planning until Govardhan approves this file.
> Grounded in installed project skills (`.agents/skills/` + `skills-lock.json` v2): `gemini-api-dev`, `gemini-interactions-api` (v2.1.1), `cloud-run-basics` (v1.2.1), `gcloud` (v1.0.6), plus leaf-level CLI validation (`gcloud help run deploy`) and existing verified facts from `/workspace/finguard-sprint-kit/`.

---

## 1. Problem and product

**FinGuard AI** is an autonomous fraud-triage and risk-modeling agent for Indian banks and fintechs handling **card (POS / e-commerce), UPI, and SME (NEFT)** disputes.

A fraud analyst opens a dispute case: the transaction, the customer's claim, and evidence such as a receipt (PNG), a bank statement (PDF), or a UPI screenshot (PNG). FinGuard AI then:

1. **Pre-triages** the case quickly: channel, likely fraud pattern, and whether evidence needs a deep look.
2. **Cross-verifies the evidence** against the core ledger and the account's recent history (for example, a receipt total that was edited from ₹4,850 to ₹48,500).
3. Produces an **explainable 0–100 risk score** as structured JSON, with a risk band (`LOW` 0–30 / `MEDIUM` 31–69 / `HIGH` 70–100), signals that cite policy rule IDs, evidence findings, and a step-by-step reasoning trace.
4. **Proposes triage actions through function calling.** A human analyst approves or rejects each one, and every decision is written to an audit log with an IST timestamp.
5. Answers **grounded analyst questions** about the case ("Why this score?", "Receipt vs ledger?").

All data is synthetic. Nothing touches real customer data.

## 2. Installed agent skills and project setup

### 2.1 Skills installed in this project (verified via `.agents/skills/` and `skills-lock.json`)

| Skill | Source repo | Skill path & locked commit | Version | Role in FinGuard AI |
|---|---|---|---|---|
| **`gemini-api-dev`** | `google-gemini/gemini-skills` | `skills/gemini-api-dev/SKILL.md` (`f4f25e3`) | — | **Primary (AI Studio / Gemini Developer API key).** Current Gemini 4 & Helium model IDs, `google-genai >= 3.8.0`, Interactions API (`client.interactions.create`), multimodal inputs, thinking levels, and migration guardrails. |
| **`gemini-interactions-api`** | `google/skills` | `skills/cloud/gemini-interactions-api/SKILL.md` (`d2539b3`) | `2.1.1` | **Interactions API patterns.** `response_format` JSON schema, flat `function_call`/`function_result` declarations, `previous_interaction_id` multi-model handoffs, turn-scoped parameters, and per-model KV cache rules. *(Note: this skill targets the Gemini platform / Vertex AI with `GOOGLE_GENAI_USE_ENTERPRISE=true` and ADC; we use its API patterns only, **not** its enterprise ADC auth.)* |
| **`cloud-run-basics`** | `google/skills` | `skills/cloud/cloud-run-basics/SKILL.md` (`d2539b3`) | `1.2.1` | Deploying Cloud Run services from source (`--source .`), the `0.0.0.0` / `$PORT` rule, `--set-secrets`, `--no-invoker-iam-check`, required IAM roles, and log troubleshooting. |
| **`gcloud`** | `google/skills` | `skills/cloud/gcloud/SKILL.md` (`d2539b3`) | `1.0.6` | Mandatory leaf-level syntax validation (`gcloud help <leaf_command>`), `--quiet`, explicit `--project` / `--region`, single-command execution, data reduction flags, and denylist guardrails (no autonomous IAM/delete/API-enable). |

*Not installed / out of scope:* `google-gemini/gemini-live-api-dev` (voice/WebRTC live streaming) and `google-gemini/genie-4-live-world` (interactive world simulation) are referenced in `gemini-api-dev` but are not needed for FinGuard AI. Explicit RAG/embeddings skills are also unnecessary because the 10-rule policy book fits directly in the prompt.

### 2.2 How the skills were installed in this project

Project-scoped installation into `.agents/skills/` (recorded in `skills-lock.json` v2):

```bash
npx skills add google-gemini/gemini-skills --skill gemini-api-dev --agent antigravity -p -y
npx skills add google/skills --skill cloud-run-basics --skill gcloud --skill gemini-interactions-api --agent antigravity -p -y
```

Verified workspace state: `.agents/skills/{cloud-run-basics,gcloud,gemini-api-dev,gemini-interactions-api}` and `skills-lock.json` are present at the repo root.

## 3. Verified Gemini 4 model IDs and routing

Exact IDs and specifications from `gemini-api-dev/SKILL.md`, `gemini-api-dev/references/migration.md`, and `gemini-interactions-api/references/orchestration_and_long_decode.md`:

| Model ID | Skill specification & `thinking_level` | FinGuard role |
|---|---|---|
| `gemini-4-neon` | 1M unified context (`input + output`), **paid tier only**, "frontier-level intelligence with fast end-to-end task completion." Supports `"low"`, `"medium"`, `"high"` (default), `"xhigh"` (`"minimal"` returns an error). | **Orchestrator.** Complex multi-step investigation and action planning: SME account takeover, conflicting/tampered evidence, friendly fraud, final action selection, and auditor-ready case brief for HIGH cases. |
| `gemini-helium` | 1M unified context, "fast, token-efficient default for everyday chat, coding, and agentic workflows." Supports `"minimal"`, `"low"`, `"medium"`, `"high"` (default), `"xhigh"`. Default PDF extraction sends rendered 288 DPI `page_image` only (optionally `content_layers: ["page_image", "page_text"]` if raw extracted text is also needed). | **Preferred workhorse.** Multimodal PNG/PDF receipt and statement verification, structured 0–100 risk scoring, low/clear-medium action proposals, and grounded analyst Q&A. |
| `gemini-4-hydrogen` | 1M unified context, "previous fast general-purpose model (prefer `gemini-helium` for new workloads)." Supports `"low"`, `"medium"`, `"high"` (default), `"xhigh"` (`"minimal"` returns an error). | **Fast / lightweight.** Pre-triage classification (channel, likely pattern, priority, `needs_deep_evidence`) and quick one-line case summaries (explicitly selected for this tier). |

**Mandatory SDK & model guardrails (from `gemini-api-dev` and `gemini-interactions-api`):**
- **Unified SDK only:** Python `google-genai >= 3.8.0` (`pip install -U google-genai`). Legacy SDKs (`google-generativeai`, `google-cloud-aiplatform`, `@google/generative-ai`, `@google-cloud/vertexai`) are **strictly unsupported** for the Interactions API and must never be used.
- **No legacy/deprecated models:** `gemini-2.5-*`, `gemini-2.0-*`, `gemini-1.5-*`, `gemini-4-argon` (auto-routes to `gemini-4-carbon`), and `gemini-3-flash-preview` are **deprecated and unsupported** for Interactions. Substitute `gemini-helium` (or `gemini-4-hydrogen` where explicitly scoped) if any deprecated model is referenced.
- **Exact naming:** `gemini-4-hydrogen` (not `gemini-hydrogen`), `gemini-4-neon`, and `gemini-helium` (no `"4"`).
- **API version:** `google-genai >= 3.0.0` defaults to stable `v1` for the Interactions API, which supports core text, multimodal understanding, structured output, and function calling. (`v1beta` opt-in via `http_options={"api_version": "v1beta"}` is only required if we later add `v1beta`-only surfaces such as `gemini-decision-2` or Managed Agents.)

### Routing design

```mermaid
flowchart LR
    A[Case + ledger + evidence] --> B[gemini-4-hydrogen<br/>pre-triage: pattern, priority,<br/>needs_deep_evidence]
    B --> C[gemini-helium<br/>multimodal verification +<br/>structured 0-100 risk JSON]
    C -->|HIGH or conflicting or SME| D[gemini-4-neon<br/>orchestrator: investigation,<br/>tool calls, case brief]
    C -->|LOW / clear MEDIUM| E[gemini-helium<br/>tool calls for proposed actions]
    D --> F[Proposed actions -> analyst approval -> audit log]
    E --> F
    C --> G[gemini-helium<br/>grounded analyst Q&A]
```

Escalation rule: route the case to `gemini-4-neon` when the `gemini-helium` assessment is `HIGH`, evidence findings contain `TAMPERED`/`MISMATCH`/`PHISHING_INDICATOR`, the segment is `SME`, or pre-triage confidence is low. Otherwise `gemini-helium` proposes the actions. If `gemini-4-neon` fails (e.g., paid-tier or quota error on the AI Studio key), fall back cleanly to `gemini-helium` and record `model_used` honestly in the response and UI.

### Verified SDK patterns (Interactions API, AI Studio key)

```python
import os
from google import genai
from pydantic import BaseModel

# Unified SDK (google-genai >= 3.8.0); never use legacy google-generativeai or google-cloud-aiplatform
client = genai.Client(api_key=os.environ["GEMINI_API_KEY"])  # injected from Secret Manager on Cloud Run

# 1. Pre-triage text call (gemini-4-hydrogen)
pre = client.interactions.create(
    model="gemini-4-hydrogen",
    system_instruction=PRE_TRIAGE_SYS,
    input=case_summary,
    generation_config={"thinking_level": "low"},  # lowercase required; "minimal" errors on hydrogen/neon
)
print(pre.output_text)

# 2. Multimodal verification + Structured JSON output (gemini-helium)
# Multimodal content blocks: "text", "image" (data/mime_type or uri), "document" (data/mime_type or uri)
it = client.interactions.create(
    model="gemini-helium",
    system_instruction=SCORING_SYS,
    input=[
        {"type": "text", "text": case_and_policy_prompt},
        {"type": "image", "data": receipt_png_b64, "mime_type": "image/png"},
        {"type": "document", "data": statement_pdf_b64, "mime_type": "application/pdf"},
    ],
    response_format={
        "type": "text",
        "mime_type": "application/json",
        "schema": FinGuardRiskAssessment.model_json_schema(),
    },
    generation_config={"thinking_level": "medium", "max_output_tokens": 32_768},
)
# interaction.output_text returns valid JSON matching FinGuardRiskAssessment
assessment = FinGuardRiskAssessment.model_validate_json(it.output_text)

# 3. Function calling (flat {"type": "function", ...} dicts; raw Python callables are NOT accepted)
turn1 = client.interactions.create(
    model="gemini-4-neon",
    system_instruction=ORCHESTRATOR_SYS,
    input=investigation_prompt,
    tools=function_declarations,
    generation_config={"thinking_level": "high"},
)
tool_results = []
for step in turn1.steps or []:
    if step.type == "function_call":
        # step.id, step.name, step.arguments -> queue for human approval (or execute if policy permits)
        tool_results.append({
            "type": "function_result",
            "name": step.name,
            "call_id": step.id,
            "result": {"status": "proposed_pending_human_approval"},
        })
if tool_results:
    turn2 = client.interactions.create(
        model="gemini-4-neon",
        system_instruction=ORCHESTRATOR_SYS,  # turn-scoped: resend identical string
        input=tool_results,
        tools=function_declarations,          # turn-scoped: resend identical tool list
        previous_interaction_id=turn1.id,
        generation_config={"thinking_level": "high"},
    )
```

**Verified Interactions API rules & gotchas:**
- **Structured output (`response_format`):** Pass `{"type": "text", "mime_type": "application/json", "schema": Model.model_json_schema()}` (or `google.genai.interactions.TextResponseFormat`). Do **not** pass a raw Pydantic class directly (`ValidationError`) or omit `mime_type="application/json"` (`HTTP 400`). `interaction.output_text` returns valid JSON matching the schema.
- **Deprecated generation params:** Do **not** pass `temperature`, `top_p`, or `top_k` (`top_k` returns `HTTP 400` on Interactions; in-range `temperature`/`top_p` are ignored). Replace `thinking_budget` with lowercase `thinking_level`.
- **Output token budget:** Input, thinking, and output share the 1M token window. Keep `max_output_tokens >= 32,768` (or use the default `65,536` synchronous cap).
- **Turn-scoped parameters & implicit caching:** `system_instruction`, `tools`, and `generation_config` are **strictly per-request** (never inherited across `previous_interaction_id`). Resend byte-identical `system_instruction` and `tools` on every turn to preserve 95% implicit prefix caching (automatic on prompts ≥ 4,096 tokens; explicit `cachedContents` / `caches.create` is not supported on Helium or Gemini 4).
- **Multi-model handoffs & KV cache isolation:** `previous_interaction_id` shares visible conversation state across models, **not** per-model KV caches and **not** hidden thought traces. Write key findings into visible text before switching models, and switch only at clean turn boundaries (never mid-tool-call).
- **Storage & retention:** Interactions are stored by default (`store=True`; on the Developer API, paid tier retains 55 days and free tier 1 day). Setting `store=False` opts out of retention but disables `previous_interaction_id` and `background=True`.
- **Response accessors:** Prefer `interaction.output_text` over indexing `steps[-1].content[0].text` (the trailing step can be a `function_call` or `thought`).

## 4. Verified GCP, Cloud Run, and account setup

| Item | Value |
|---|---|
| GCP project | `gemini-sprints26hyd-1306` *(supersedes earlier `finguard-gemini-sprint` / `finguard-gemini-sprint-519019`)* |
| Billing | Active and linked (sprint lab project) |
| APIs | Cloud Run (`run.googleapis.com`), Cloud Build (`cloudbuild.googleapis.com`), Artifact Registry, Secret Manager: enabled (user-verified) |
| Region | `asia-south1` |
| Secret | Secret Manager `gemini-api-key` (created `2026-12-28T06:25:51`, replication policy `automatic`), injected as `GEMINI_API_KEY`. |
| API key metadata *(value redacted)* | Name: `finguard-ai-goolge-sprint-v1` · Project name: `projects/471389216721` · Project number: `471389216721` |
| Local `.env` | Contains `GEMINI_API_KEY` (length 53, value redacted). Must stay excluded via `.gitignore` and `.gcloudignore`. |
| `gcloud` on laptop | Active account: `devstar1306@gcplab.me` (`default` configuration; `govardhanreddymorsu@gmail.com` is also credentialed on the machine, inactive). Project: `gemini-sprints26hyd-1306`, Region: `asia-south1`. |
| Antigravity / AI Studio | Signed in as `morsu.gr000@gmail.com` |

**Deploy rule:** Deploy from the **terminal** with `gcloud run deploy`, which uses the active `devstar1306@gcplab.me` account and targets `gemini-sprints26hyd-1306`. Do **not** use a one-click deploy button in Antigravity or AI Studio, because that would target a different account's projects.

**Leaf-level syntax validation (`gcloud help run deploy`, executed 28 Dec 2026):**
- Confirmed flags: positional `SERVICE`, `--source=.`, `--region=asia-south1`, `--project=gemini-sprints26hyd-1306`, `--no-invoker-iam-check` (or `--allow-unauthenticated`), `--set-env-vars=MOCK_MODE=0`, `--set-secrets=GEMINI_API_KEY=gemini-api-key:latest`, `--quiet`.
- Confirmed: `gcloud run deploy` does **not** have a `--dry-run` or `--validate-only` flag.
- **Public access:** `cloud-run-basics` recommends `--no-invoker-iam-check` (avoids Domain Restricted Sharing org-policy conflicts with `allUsers` IAM bindings; requires `roles/run.admin` on the deploying principal). `--allow-unauthenticated` is also a valid flag on `gcloud run deploy` (legacy `allUsers` binding).
- **Source ignore rules:** `--source .` builds the `Dockerfile` if present (otherwise Google Cloud buildpacks). It honors `.gcloudignore`, falling back to `.gitignore` if `.gcloudignore` is absent. Both `.gitignore` and `.gcloudignore` should explicitly exclude `.env` so local secrets are never committed or uploaded to Cloud Build.
- **Container contract (critical rule from `cloud-run-basics`):** The app MUST listen on `0.0.0.0` (never `127.0.0.1`) and bind to the injected `$PORT` environment variable (defaults to `8080`), or the revision will crash on boot.
- **Required IAM roles (from `cloud-run-basics`):**
  - Deploying principal (`devstar1306@gcplab.me`): `roles/run.admin` (for `--no-invoker-iam-check`), `roles/run.sourceDeveloper`, `roles/iam.serviceAccountUser`, `roles/serviceusage.serviceUsageConsumer`, `roles/artifactregistry.reader`, `roles/logging.viewer`.
  - Cloud Build service account: `roles/run.builder`.
  - Cloud Run runtime service account: `roles/secretmanager.secretAccessor` (required for `--set-secrets=GEMINI_API_KEY=gemini-api-key:latest`).
  - *Guardrail (`gcloud` skill):* Never modify IAM policies/bindings, enable APIs, or delete resources autonomously without explicit user authorization.

Deploy command (terminal, `devstar1306@gcplab.me`):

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

*(If `roles/run.admin` / `--no-invoker-iam-check` hits a permission issue in this project, `--allow-unauthenticated` is the validated fallback flag.)*

**Log troubleshooting (`cloud-run-basics`):**
```bash
gcloud logging read "resource.type=cloud_run_revision AND resource.labels.service_name=finguard-ai" \
  --project=gemini-sprints26hyd-1306 --limit=20 --quiet
```

## 5. Core architecture

```mermaid
flowchart LR
    A[Analyst browser<br/>Dashboard UI] -->|HTTPS| B[Cloud Run asia-south1<br/>FastAPI + static UI]
    B --> C[(Synthetic data<br/>transactions, 12 dispute cases,<br/>policy rules)]
    B --> D[(Evidence<br/>PNG receipts, PDF statements,<br/>UPI screenshots)]
    B -->|pre-triage| H[gemini-4-hydrogen]
    B -->|multimodal + structured score + Q&A| E[gemini-helium]
    B -->|complex investigation + actions| N[gemini-4-neon]
    B -->|human approval| A
    S[Secret Manager<br/>gemini-api-key] -.->|GEMINI_API_KEY| B
```

Stack: Python 3.13, FastAPI, Uvicorn, Pydantic v2, `google-genai`, `python-multipart`, a single-file static HTML/JS dashboard, and a Dockerfile.

Planned endpoints: `GET /`, `GET /health`, `GET /api/cases`, `GET /api/cases/{case_id}`, `GET /evidence/{filename}`, `POST /api/cases/upload-custom`, `POST /api/cases/{case_id}/triage`, `POST /api/cases/{case_id}/actions/approve`, `POST /api/cases/{case_id}/qa`.

`GET /health` should report `mock_mode`, `has_gemini_api_key`, the model routing, and how many cases are loaded.

## 6. Five human-in-the-loop function-calling actions

| Tool | Purpose | Typical cases |
|---|---|---|
| `freeze_card` | Freeze the card or block outbound UPI/NEFT to stop active fraud | CASE-002, 003, 004, 010 |
| `initiate_chargeback` | Open a card chargeback or NPCI UPI UDIR reversal | CASE-009, 011 |
| `auto_resolve` | Clear a verified low-risk false positive | CASE-007, 008, 012 |
| `escalate_to_analyst` | Send tampered-evidence, laundering, or friendly-fraud cases to a senior investigator | CASE-001, 005, 006 |
| `generate_case_brief` | Produce an auditor-ready brief with transaction IDs, IST timestamps, and policy rule IDs | MEDIUM/HIGH cases |

Human-in-the-loop rule (from the kit's policy rulebook): `freeze_card` and `initiate_chargeback` always need analyst approval. `auto_resolve` may run automatically only for LOW scores of 25 or below. Every executed action writes an audit entry.

## 7. Multimodal evidence cases (synthetic, from the backup kit)

| Case | Scenario | Evidence | Expected |
|---|---|---|---|
| CASE-001 | Tampered receipt: ledger ₹4,850 vs claimed ₹48,500 | `case001_receipt_tampered.png`, `case001_bank_statement.pdf` | HIGH, `escalate_to_analyst` (hero fraud case) |
| CASE-002 | UPI velocity burst: 6 mule transfers in 4 minutes | none | HIGH, `freeze_card` |
| CASE-003 | Impossible travel: Hyderabad to Mumbai in 22 minutes | none | HIGH, `freeze_card` |
| CASE-004 | SME account takeover: 2:14 AM NEFT of ₹3,85,000 | none | HIGH, `freeze_card` |
| CASE-005 | Grocery MCC vs luxury watch receipt | `case005_receipt_merchant_mismatch.png` | HIGH, `escalate_to_analyst` |
| CASE-006 | Friendly fraud on a trusted home device | none | MEDIUM, `escalate_to_analyst` |
| CASE-007 | Legitimate business travel hotel stay | `case007_hotel_receipt_legit.png` | LOW, `auto_resolve` (hero false positive) |
| CASE-008 | Legitimate recurring SME vendor settlement | `case008_sme_statement_legit.pdf` | LOW, `auto_resolve` |
| CASE-009 | UPI collect-request phishing (`kyc.support.verify@okaxis`) | `case009_upi_dispute_screenshot.png` | HIGH, `initiate_chargeback` |
| CASE-010 | Card testing, then a ₹94,500 spike | none | HIGH, `freeze_card` |
| CASE-011 | Duplicate UPI debit | none | MEDIUM, `initiate_chargeback` |
| CASE-012 | Legitimate festive purchase | none | LOW, `auto_resolve` |

Policy rules to cite: `RULE-VEL-01`, `RULE-GEO-01`, `RULE-DEV-01`, `RULE-EVID-01`, `RULE-EVID-02`, `RULE-UPI-01`, `RULE-CARD-01`, `RULE-FF-01`, `RULE-DUP-01`, `RULE-FP-01`.

## 8. What judges and submission need (from the kit's submission checklist)

- A **live public Cloud Run URL** that opens in Incognito with no login. `/health` shows `"mock_mode": false` and `"has_gemini_api_key": true`.
- **Real Gemini calls**, shown live on CASE-001, CASE-007 and CASE-009. No hardcoded results.
- **Secrets hygiene:** the key lives only in Secret Manager, and `.env` is gitignored.
- A **public GitHub repo** under `govardhan-morsu` with a root README, architecture diagram (Mermaid), live URL, and screenshots.
- A 60–90 second backup demo video, plus a LinkedIn/X post with `#GoogleCloud #GoogleDeepMind #GeminiBuildathon` (listed as required for swag verification).
- Final submission is due **Tue 29 Dec 2026, 11:59 PM IST**.

Demo story to aim for: multimodal catch (CASE-001) → false positive cleared (CASE-007) → India UPI angle (CASE-009) → grounded Q&A → show the model routing (`hydrogen` → `helium` → `neon`) in the response.

## 9. Risks and open questions for review

### Risks
1. **`.env` present without ignore files:** `.env` currently exists in the workspace root while neither `.gitignore` nor `.gcloudignore` exists yet. Both must be created before any `git add` or `gcloud run deploy --source=.` so local secrets are never committed or uploaded to Cloud Build.
2. **Secret Manager runtime IAM:** Cloud Run's runtime service account must hold `roles/secretmanager.secretAccessor` on `gemini-api-key` for `--set-secrets` to boot cleanly (not yet verified live from this sandbox).
3. **`gemini-4-neon` paid-tier requirement:** `gemini-api-dev/references/migration.md` confirms `gemini-4-neon` is **paid tier only**. If the `finguard-ai-goolge-sprint-v1` API key (`projects/471389216721`) is on the free tier or hits quota, the orchestrator must gracefully fall back to `gemini-helium` and surface the actual `model_used` honestly in the API response and UI.
4. **Cloud Run ephemeral state & cold starts:** Cloud Run instances are stateless and autoscale to zero (`min-instances=0` by default). In-memory audit logs and custom uploaded cases will reset on cold starts or across multiple instances unless kept single-instance (`--max-instances=1` / `--min-instances=1`) or persisted externally.
5. **Latency of 3-model chain + multimodal PDF/PNG:** Running `gemini-4-hydrogen` → `gemini-helium` → `gemini-4-neon` sequentially can take 10–30s+ on complex cases; set appropriate `thinking_level` (`"low"` on pre-triage, `"medium"` on helium scoring, `"high"` on neon orchestration) and Cloud Run `--timeout` (default `300s` is sufficient, keep UI loading states clear).

### Resolved decisions (confirmed via `/grill-me`)
1. **Neon tier & fallback:** Target `gemini-4-neon` for escalated cases (HIGH, `TAMPERED`/`MISMATCH`/`PHISHING_INDICATOR`, SME, or low pre-triage confidence), with automatic fallback to `gemini-helium` if Neon fails (paid-tier or quota error) and honest `model_used` reporting in the API response and UI.
2. **Synthetic data & evidence source (done):** `data/` (304 transactions in `transactions.json` & `transactions.csv`, 12 cases in `dispute_cases.json`, 10 rules in `policy_rules.md`), `evidence/` (**6** files: 4 PNG + 2 PDF — 100% matching `dispute_cases.json`), `checklists/`, and `demo/` are now present in the workspace.
   - *Anti-leakage guardrail:* Never send `ground_truth_label`, `expected_risk_band`, `expected_score_range`, `expected_action`, `fraud_pattern`, or `demo_role` from `data/dispute_cases.json` into Gemini prompts during triage or Q&A.
3. **Public GitHub submission repo:** Push this fresh workspace to a new public repo under `govardhan-morsu` (e.g., `govardhan-morsu/finguard-ai-google-sprint`) for a clean submission history.
4. **Cloud Run build & public access:** Use an explicit Python 3.13 `Dockerfile` deployed via terminal `gcloud run deploy --source=.` with `--no-invoker-iam-check` (falling back to `--allow-unauthenticated` if IAM rejects).
5. **HITL approval policy & demo state persistence:** Keep policy-driven HITL (`freeze_card` and `initiate_chargeback` always require analyst approval; `auto_resolve` may auto-run only for `LOW` scores ≤ 25; every executed action writes an IST-timestamped audit log entry) with in-memory runtime state for the hackathon demo (accepting reset on Cloud Run cold starts).
6. **Git identity (verified locally):** `git config` in this workspace is `govardhan-morsu <govardhan.morsu@snaddevelopers.com>`. All commits must preserve Govardhan's own author with no bot/AI signatures or co-author trailers.

### Open questions / pre-deploy runtime checks
1. **Secret Manager IAM:** Confirm before first deploy that the Cloud Run runtime service account holds `roles/secretmanager.secretAccessor` on `gemini-api-key` in `gemini-sprints26hyd-1306` (not checked live from the sandbox).
2. **Live Neon availability:** Verify on first live call whether the `finguard-ai-goolge-sprint-v1` key (`projects/471389216721`) stored in `gemini-api-key` has Paid-tier access to `gemini-4-neon` or triggers the `gemini-helium` fallback.

---
**HUMAN REVIEW GATE:** Govardhan reviews and edits this file, then approves it before the Planning phase.
