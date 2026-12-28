# FinGuard AI — Architecture Overview

## Executive Summary
**FinGuard AI** is a live autonomous fraud-triage and risk-modeling agent for Indian retail and SME banking operations (UPI, Card POS/E-Com, NEFT). Built with **Google Antigravity / Google AI Studio**, powered by live **Gemini 4 API** calls (`google-genai` Interactions API), and deployed as a public containerized service on **Google Cloud Run**, FinGuard AI verifies multimodal dispute evidence (receipts, PDF bank statements, UPI screenshots), produces an explainable 0–100 structured JSON risk score with policy citations, proposes function-calling triage actions under human-in-the-loop approval, and supports natural-language analyst Q&A.

## System Architecture

```mermaid
flowchart LR
    A[Fraud Analyst Browser<br/>Dashboard UI] -->|HTTPS| B[Google Cloud Run<br/>FastAPI Service]
    B -->|Load Synthetic Data & Rules| C[(Synthetic Banking Dataset<br/>304 Txns · 12 Cases · 10 Policy Rules)]
    B -->|Read Evidence 4 PNG / 2 PDF| D[(Evidence Store<br/>Receipts · PDF Statements · UPI)]
    B -->|1. Pre-triage| H[gemini-4-hydrogen]
    B -->|2. Multimodal Verification +<br/>Structured Score + Q&A| E[gemini-helium]
    B -->|3. Escalated Investigation +<br/>5 Triage Tool Calls| N[gemini-4-neon<br/>fallback: gemini-helium]
    E -->|Validated JSON + Tool Calls| B
    N -->|Tool Calls + Case Brief| B
    H -->|Pre-triage JSON/Summary| B
    B -->|Human-in-the-Loop Approval| A
    F[Google Secret Manager<br/>gemini-api-key] -.->|GEMINI_API_KEY| B
```

## Key Technical Design Decisions
1. **Multimodal Cross-Verification (Vision + PDF + Ledger):** Receipts (PNG), UPI dispute screenshots (PNG), and bank statements (PDF) are passed natively to Gemini alongside the core transaction log and last 10 account transactions, catching both visual/arithmetic receipt tampering (`CASE-001`) and merchant/MCC laundering mismatches (`CASE-005`).
2. **Type-Safe Structured Outputs:** Risk assessments use Pydantic v2 JSON Schema (`FinGuardRiskAssessment.model_json_schema()`) via the `google-genai` Interactions API, guaranteeing valid 0–100 scores, risk bands (`LOW`/`MEDIUM`/`HIGH`), policy rule citations, and step-by-step `reasoning_trace[]` on every call.
3. **Human-in-the-Loop Function Calling:** Gemini selects from 5 declared banking tools (`freeze_card`, `initiate_chargeback`, `auto_resolve`, `escalate_to_analyst`, `generate_case_brief`). High-impact actions require one-click analyst approval and write an immutable IST-timestamped receipt and auditor-ready case brief to the audit log.
4. **3-Tier Model Routing & Fallback:** Uses `gemini-4-hydrogen` for fast pre-triage classification and one-line summaries, `gemini-helium` (1M context, fast, token-efficient; $1.50/$7.50 per 1M tokens) as the workhorse for multimodal PNG/PDF verification, structured 0–100 scoring, and grounded Q&A, and `gemini-4-neon` (paid tier only) as the orchestrator for escalated/complex cases (`HIGH`, `TAMPERED`/`MISMATCH`/`PHISHING_INDICATOR`, `SME`, or low pre-triage confidence) — automatically falling back to `gemini-helium` with honest `model_used` reporting if Neon is unavailable.
5. **Cloud Run Security & Portability:** Stateless single-container deployment on `gemini-sprints26hyd-1306` / `asia-south1` (Mumbai) via terminal `gcloud run deploy --source=. --no-invoker-iam-check` (fallback `--allow-unauthenticated`), explicit Python 3.13 `Dockerfile` listening on `0.0.0.0:$PORT`, with `GEMINI_API_KEY` injected via Google Secret Manager (`gemini-api-key:latest`).

## Verified References
- Gemini API Models (late 2026): https://ai.google.dev/gemini-api/docs/models
- Gemini API Structured Outputs: https://ai.google.dev/gemini-api/docs/structured-output
- Gemini API Function Calling: https://ai.google.dev/gemini-api/docs/function-calling
- Gemini API Multimodal Image & PDF Docs: https://ai.google.dev/gemini-api/docs/image-understanding and https://ai.google.dev/gemini-api/docs/document-processing
- Cloud Run Deploy from Source & Secrets: https://docs.cloud.google.com/run/docs/deploying-source-code and https://docs.cloud.google.com/run/docs/configuring/services/secrets
