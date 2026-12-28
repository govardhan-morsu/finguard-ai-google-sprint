# FinGuard AI — 2–3 Minute Live Judge Demo Script & Q&A Prep

## The Golden Demo Flow (2 min 30 sec total)

### 0:00 – 0:25 | Hook & Live Proof
- Open your **public Cloud Run URL** (`https://finguard-ai-gxvdltse5a-el.a.run.app`).
- Point to the top-right badges: **`LIVE GEMINI API`** and the **actual model routing / `model_used`** (`gemini-4-hydrogen` → `gemini-helium` → `gemini-4-neon`, or honest fallback to `gemini-helium`).
- Say: *"Banks in India face surging UPI, card, and SME disputes — and manual reviews across transaction logs, PDF statements, and receipt images cause slow fraud response and painful false positives. FinGuard AI is a live autonomous fraud-triage agent running on Cloud Run with real Gemini multimodal verification, structured JSON scoring, and human-in-the-loop function calling."*

### 0:25 – 1:15 | Demo 1: Clear Fraud — `CASE-001` (Tampered Receipt Amount)
1. Select **`CASE-001`** (*Tampered Receipt Amount Claim — Deccan Electronics*).
2. Show the **Multimodal Evidence Viewer**: point out the uploaded PNG receipt claiming **₹48,500** next to the PDF bank statement.
3. Click **`Run Gemini Triage`** live (real 3-stage API chain across `gemini-4-hydrogen` → `gemini-helium` → `gemini-4-neon`, ~35–60 seconds; use that window to narrate the 3-tier routing and multimodal verification, or pre-triage `CASE-001` in advance and run `CASE-007` live).
4. Highlight what Gemini caught automatically:
   - **Risk Gauge:** ~80+ **HIGH RISK**
   - **Evidence Finding (`TAMPERED`):** Line items sum to **₹4,850**, contradicting the patched red Grand Total of **₹48,500**, AND the PDF bank statement confirms **₹4,850** settled on `TXN-20001`.
   - **Reasoning Trace:** Step-by-step audit trail citing `RULE-EVID-01`.
5. In the right **Autonomous Actions** panel, click **`Approve & Execute`** on `generate_case_brief()` to show **Human-in-the-Loop** execution and the instant **Auditor-Ready Case Brief** in the audit log.

### 1:15 – 1:55 | Demo 2: False Positive Cleared — `CASE-007` (Legitimate Business Travel)
1. Click **`CASE-007`** (*Legitimate Business Travel — Taj MG Road Bengaluru*).
2. Say: *"Good fraud systems don't just block — they also stop annoying genuine customers."*
3. Click **`Run Gemini Triage`** live.
4. Highlight:
   - **Risk Gauge:** drops to **~10–14 / 100 LOW RISK (Green)**.
   - Gemini corroborated the Bengaluru hotel receipt PNG against the customer's **IndiGo HYD–BLR flight** booked 28 hours earlier in the account history, applied `RULE-FP-01`, and called **`auto_resolve()`**.

### 1:55 – 2:30 | Demo 3: Analyst Q&A Copilot (+ Optional India UPI Bonus)
1. In the **Analyst Q&A Copilot**, click **"Compare the receipt evidence against the bank ledger"** (or type a judge's question live!).
2. Show the grounded, policy-cited answer referencing exact INR figures and transaction IDs.
3. *(If you have 20 extra seconds)* Click **`CASE-009`** (*UPI Collect Request Phishing Scam*) to show the India-specific **NPCI UDIR** angle (`kyc.support.verify@okaxis`).

---

## Likely Google Judge Questions & Crisp Answers

1. **Q: Are these real Gemini API calls or mocked?**
   - **A:** 100% live Gemini API calls via the `google-genai` Interactions API. `/health` confirms `mock_mode: false`, and you can upload any custom receipt image right now via "+ Upload Custom Case" to verify.
2. **Q: Why 3-tier routing (`gemini-4-hydrogen` → `gemini-helium` → `gemini-4-neon`) instead of one big model?**
   - **A:** Interactive fraud triage needs low latency and predictable unit economics at banking volume. `gemini-4-hydrogen` handles fast pre-triage classification; `gemini-helium` (1M context, token-efficient) is our workhorse for multimodal PNG/PDF verification, structured 0–100 scoring, and grounded Q&A; and `gemini-4-neon` (paid tier) orchestrates complex escalated cases (HIGH, tampered/mismatched evidence, SME). If Neon isn't available on the key's tier, it cleanly falls back to `gemini-helium` and reports `model_used` honestly.
3. **Q: Why human-in-the-loop instead of fully autonomous card freezes?**
   - **A:** In regulated banking (RBI/NPCI), freezing a customer's card or filing a chargeback has legal and customer-experience impact. FinGuard AI uses Gemini function calling to prepare exact tool payloads and auto-resolves verified low-risk false positives, while gating high-impact actions behind one-click analyst approval with an IST audit trail.
4. **Q: How do you prevent hallucinations in risk scores or case briefs?**
   - **A:** Three layers: (1) strict Pydantic v2 JSON Schema via `response_format` enforcing score bounds, enums, and required fields; (2) explicit grounding rules in the system prompt requiring every signal to cite a policy rule ID from `policy_rules.md` and exact transaction IDs from the provided context; (3) cross-modal verification against both the core ledger and PDF statement.
5. **Q: How is the API key secured on Cloud Run?**
   - **A:** Stored in Google Secret Manager (`gemini-api-key` in `gemini-sprints26hyd-1306`) and mounted at runtime via `--set-secrets=GEMINI_API_KEY=gemini-api-key:latest`, never committed to source control.
6. **Q: What would you add next for production?**
   - **A:** Cloud SQL / BigQuery for live transaction streams, Pub/Sub event ingestion, Cloud Storage for encrypted evidence retention, Model Armor / PII redaction before LLM calls, and evaluation benchmarks against historical labeled disputes.
7. **Q: Tell us about your background building this solo.**
   - **A:** I'm a Team Lead at SNAD Developers in Hyderabad with ~4.3 years in full-stack (Java/Spring Boot, .NET, Angular, AWS/CDK) and about 1 year of hands-on AI/GenAI work building an AI ticket-context summarizer and natural-language query engine in production. This sprint was my first deep build on GCP + Cloud Run + Gemini 4, and the single-container FastAPI + Cloud Run workflow made going from idea to live URL super smooth.
