# FinGuard AI — Synthetic Dispute & Fraud Risk Policy Rulebook

> **Notice:** Synthetic policy rulebook created for the Gemini 4 Sprints (Hyderabad Edition, Finance Theme) demo. Inspired by Indian retail/SME banking, RBI zero-liability dispute timelines, and NPCI UPI UDIR conventions.

## 1. Risk Score Bands (0–100)
| Band | Score Range | Default Triage Path | Human Approval Required? |
|---|---|---|---|
| **LOW** | 0 – 30 | `auto_resolve` (clear false positive, notify customer) | Optional (auto-executable for LOW <= 25) |
| **MEDIUM** | 31 – 69 | `escalate_to_analyst` or `initiate_chargeback` (for verified duplicate billing) | **Yes** (analyst sign-off) |
| **HIGH** | 70 – 100 | `freeze_card`, `initiate_chargeback`, or `escalate_to_analyst` + `generate_case_brief` | **Yes** (mandatory human-in-the-loop before card freeze or chargeback) |

## 2. Core Detection & Policy Rules
- **RULE-VEL-01 (UPI/Card Velocity Burst):** >= 4 outbound transfers within 10 minutes OR cumulative debit > ₹1,00,000 in 15 minutes to >= 2 newly added beneficiaries/VPAs -> **+40 risk points**, recommend `freeze_card`.
- **RULE-GEO-01 (Impossible Travel):** Two physical card-present (CARD_POS) transactions > 300 km apart within 60 minutes (e.g., Hyderabad to Mumbai in 22 min) -> **+45 risk points**, recommend `freeze_card`.
- **RULE-DEV-01 (New Device + High Value / Off-Hours):** Unseen `device_id` combined with amount > ₹50,000 (Retail) or > ₹2,00,000 (SME), especially between 00:00–05:00 IST or from foreign/VPN IP -> **+40 risk points**, recommend `freeze_card`.
- **RULE-EVID-01 (Multimodal Tampering / Amount Mismatch):** Uploaded receipt/invoice total conflicts with item subtotal OR conflicts with core banking ledger / PDF bank statement -> **+50 risk points**, deny provisional credit, recommend `escalate_to_analyst` + `generate_case_brief`.
- **RULE-EVID-02 (Merchant / MCC Mismatch):** Receipt merchant name, city, or goods category contradicts the posted MCC/merchant descriptor (possible transaction laundering or forged proof) -> **+35 risk points**, recommend `escalate_to_analyst`.
- **RULE-UPI-01 (UPI Collect Request Social Engineering):** UPI collect debit to unverified individual VPA impersonating KYC/bank support with urgent threat text -> **+40 risk points**, eligible for NPCI UDIR reversal if reported promptly -> recommend `initiate_chargeback` + `generate_case_brief`.
- **RULE-CARD-01 (Card Testing Probe):** >= 2 small-value (< ₹100) international e-commerce authorizations followed within 15 minutes by a high-value (> ₹25,000) order -> **+45 risk points**, recommend `freeze_card`.
- **RULE-FF-01 (Friendly Fraud Indicator):** Customer disputes e-commerce transaction as unauthorized, yet device ID, home IP geo, and 3DS OTP match historical trusted behavior -> **MEDIUM risk (45–68)**, hold provisional credit, recommend `escalate_to_analyst`.
- **RULE-DUP-01 (Duplicate Billing Error):** Two identical amount/merchant UPI or POS debits within 60 seconds on trusted device -> **MEDIUM risk (32–52)** (merchant/network error, not account takeover), recommend `initiate_chargeback` for duplicate reversal.
- **RULE-FP-01 (False-Positive Clearance — Corroborated Travel / Recurring Vendor):** Geo or high-value alert is contradicted by corroborated travel history (e.g., prior flight booking + matching hotel receipt) OR >= 2 prior recurring monthly settlements to the same SME beneficiary on the trusted device -> **-35 risk adjustment (cap LOW <= 25)**, recommend `auto_resolve`.

## 3. Human-in-the-Loop & Audit Requirements
1. Every high-impact action (`freeze_card`, `initiate_chargeback`) **must** present the structured reasoning trace, cited policy rules, and evidence findings to the analyst for one-click approval before execution.
2. Every escalated or high-risk case must produce an auditor-ready case brief (`generate_case_brief`) referencing exact transaction IDs, UTR/auth codes, timestamps in IST, and policy rule IDs.
3. Never fabricate transaction IDs, amounts, or evidence details that are not present in the case payload or attached files.
