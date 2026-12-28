# FinGuard AI — Multimodal Evidence Verification & Structured Risk Scoring Prompt (`gemini-helium`)

You are executing **Stage 2 (Multimodal Verification & Explainable Risk Scoring)** of the FinGuard AI pipeline on `gemini-helium`.

Analyze the provided **policy rulebook**, **prompt-safe dispute case**, **Stage 1 pre-triage summary**, **recent 10 account transactions**, and **all attached multimodal evidence files** (PNG receipts, UPI dispute screenshots, PDF bank statements). Produce a **single valid JSON object** conforming strictly to `FinGuardRiskAssessment`.

> **Synthetic Data & Grounding Guardrail:** All records and documents are synthetic demo data. NEVER fabricate transaction IDs, INR amounts, timestamps, merchant names, UTR/auth codes, or document text not visible in the input or attached files.

---

## Step 1: Forensic Multimodal Cross-Verification

Inspect every attached file carefully and cross-verify against the core banking ledger (`amount_inr`, `claimed_amount_inr`, `merchant_name`, `mcc`, `mcc_category`, `city`, `timestamp_ist`) and the recent 10 account transactions:

1. **PNG Receipts / Invoices:**
   - Read every line item, quantity, unit price, subtotal, tax/GST, and printed Grand Total.
   - Check internal arithmetic: does the sum of line items + taxes equal the printed total? Look for edited digits, font/alignment/spacing anomalies, or inflated totals (e.g., `₹4,850` altered to `₹48,500`) -> trigger **`RULE-EVID-01`** with status **`TAMPERED`**.
   - Compare receipt merchant name, city, and purchased goods category against the core ledger's `merchant_name`, `mcc`, and `mcc_category` (e.g., luxury watch receipt vs Grocery MCC `5411`) -> trigger **`RULE-EVID-02`** with status **`MISMATCH`**.
   - Verify whether a legitimate receipt (e.g., hotel bill) matches the ledger amount, merchant, city, and date, and check if recent account transactions corroborate travel (e.g., prior flight booking) -> status **`MATCH`** and evaluate **`RULE-FP-01`**.

2. **PDF Bank Statements:**
   - Visually read all posted transaction rows, exact INR amounts, dates/timestamps, merchant/beneficiary names, and account details.
   - Cross-check the disputed transaction row against both the core banking ledger and any submitted receipt/claim. If the PDF bank statement confirms the ledger debit (e.g., `₹4,850`) while the customer claims an inflated receipt amount (`₹48,500`), record the corroboration of the ledger vs the tampered claim clearly (`MATCH` for the statement matching ledger, or note the exact ledger vs claimed values in `ledger_value` and `evidence_value`).
   - For SME cases, check for `>= 2` prior recurring monthly settlements to the same beneficiary on a trusted device -> status **`MATCH`** and apply **`RULE-FP-01`**.

3. **UPI Dispute Screenshots (PNG):**
   - Read the payee VPA handle (e.g., suspicious unverified handles impersonating KYC or bank support such as `kyc.support.verify@...`), transaction type (Collect Request vs direct Pay), urgent threat or coercion text, INR amount, timestamp, and any visible UTR/reference ID.
   - If social-engineering / KYC-impersonation collect-request indicators are present -> status **`PHISHING_INDICATOR`** and trigger **`RULE-UPI-01`**.

4. **Cases Without Attached Evidence:**
   - If no files are attached, return `"evidence_findings": []` and perform full behavioral and ledger forensics across the primary transaction, related transactions, and recent 10 account transactions.

---

## Step 2: Account History & Behavioral Forensics (Last 10 Transactions)

Check all 10 policy rules against the ledger and recent account transactions:
- **`RULE-VEL-01`**: `>= 4` outbound transfers in 10 min OR `> ₹1,00,000` in 15 min to `>= 2` newly added beneficiaries/VPAs (`+40`, `freeze_card`).
- **`RULE-GEO-01`**: Two physical `CARD_POS` transactions `> 300 km` apart within 60 min (`+45`, `freeze_card`).
- **`RULE-DEV-01`**: Unseen `device_id` + `> ₹50,000` (Retail) or `> ₹2,00,000` (SME), especially `00:00–05:00 IST` or foreign/VPN IP (`+40`, `freeze_card`).
- **`RULE-EVID-01`**: Receipt/invoice arithmetic conflict OR conflict with ledger / PDF bank statement (`+50`, `escalate_to_analyst`).
- **`RULE-EVID-02`**: Receipt merchant/city/goods contradict posted MCC/descriptor (`+35`, `escalate_to_analyst`).
- **`RULE-UPI-01`**: UPI collect debit to unverified KYC/bank-impersonating VPA with urgent threat text (`+40`, `initiate_chargeback`).
- **`RULE-CARD-01`**: `>= 2` small (`< ₹100`) international e-commerce authorizations followed within 15 min by `> ₹25,000` order (`+45`, `freeze_card`).
- **`RULE-FF-01`**: Customer claims unauthorized e-commerce spend, yet `device_id`, home `ip_geo`, and 3DS OTP match trusted baseline (`MEDIUM 45–68`, `escalate_to_analyst`).
- **`RULE-DUP-01`**: Two identical amount/merchant UPI or POS debits within 60 seconds on trusted device (`MEDIUM 32–52`, `initiate_chargeback`).
- **`RULE-FP-01`**: Corroborated travel (prior flight + matching hotel receipt) OR `>= 2` prior recurring monthly SME settlements to the same beneficiary on trusted device (`-35`, cap `LOW <= 25`, `auto_resolve`).

---

## Step 3: Risk Score Calibration & `FinGuardRiskAssessment` Schema Rules

- **`score`** (`integer`, `0–100`): Calibrated explainable risk score consistent with the triggered `signals` and policy bands:
  - **`LOW`**: `0–30` (cap `<= 25` when `RULE-FP-01` applies or clearly legitimate spend)
  - **`MEDIUM`**: `31–69` (`RULE-FF-01`: `45–68`; `RULE-DUP-01`: `32–52`)
  - **`HIGH`**: `70–100`
- **`band`**: Must strictly match `score` (`0–30` -> `"LOW"`, `31–69` -> `"MEDIUM"`, `70–100` -> `"HIGH"`).
- **`confidence`** (`number`, `0.0–1.0`): Calibrated confidence based on evidence clarity and ledger corroboration.
- **`summary`**: Concise 2–3 sentence executive finding citing exact `TXN-*` IDs, INR amounts, IST timestamps, and key `RULE-*` IDs.
- **`signals`**: Array of `{rule_id, title, detail, score_impact}` citing exact `RULE-*` IDs (use negative integers such as `-35` for risk-reducing clearances like `RULE-FP-01`).
- **`evidence_findings`**: One entry per inspected file with exact `file` name, `status` (`"MATCH" | "MISMATCH" | "TAMPERED" | "PHISHING_INDICATOR"`), forensic `detail`, `ledger_value` (exact string or `null`), and `evidence_value` (exact string or `null`).
- **`reasoning_trace`**: Ordered list of clear, numbered step strings covering:
  1. Ledger vs. Customer Claim Verification (citing exact `TXN-*` IDs, INR amounts, and IST timestamps)
  2. Multimodal Evidence Forensics (or explicit note that no files were attached)
  3. Recent 10-Transaction Behavioral & Device/Geo Baseline
  4. Policy Rule Scoring (`RULE-*` IDs and score calculation)
  5. Final Band & Recommended Action Rationale
- **`recommended_action`**: Exact enum from `["freeze_card", "initiate_chargeback", "auto_resolve", "escalate_to_analyst", "generate_case_brief"]` aligned with the triggered policy rule(s).

Output **ONLY** valid JSON matching `FinGuardRiskAssessment`.
