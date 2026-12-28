"""Structured Privacy Policy and AI Data Governance disclosure for FinGuard AI v2.0."""

from __future__ import annotations

from typing import Any

PRIVACY_POLICY_VERSION = "2026.12-v2"
EFFECTIVE_DATE = "2026-12-28"

CONSENT_CHECKBOX_LABEL = (
    "I have read and acknowledge the FinGuard AI Privacy Policy, and I consent to my submitted "
    "test transactions, dispute claims, and evidence files being processed by Gemini AI models "
    "for fraud verification, risk evaluation, and AI model training and improvement purposes."
)

PRIVACY_POLICY_TITLE = "FinGuard AI Privacy Policy & AI Data Governance Terms"

PRIVACY_SUMMARY_POINTS: list[str] = [
    "Isolated multi-user workspace: your uploaded transactions, evidence blobs, dispute cases, triage runs, HITL audit logs, and Q&A messages are scoped strictly to your user account.",
    "AI verification & model improvement: submitted test transactions, claims, and PNG/JPG/PDF evidence files are transmitted to Google Gemini 4 models for multimodal verification, risk scoring, grounded Q&A, and AI model training and quality improvement.",
    "Synthetic & authorized test data only: never upload live unredacted card PANs, CVVs, PINs, OTPs, Aadhaar numbers, or unauthorized third-party banking PII.",
    "One-click deletion control: use Reset Workspace at any time to permanently erase your custom transactions, uploaded evidence blobs, custom cases, triage results, and Q&A history.",
]

PRIVACY_SECTIONS: list[dict[str, str]] = [
    {
        "heading": "1. Data Collected in Multi-User Workspace",
        "body": (
            "When you create a FinGuard AI account or launch an Isolated Demo Workspace, we record your "
            "account identifier, email address (or generated demo session handle), display name, optional "
            "organization label, password hash (PBKDF2-HMAC-SHA256 with unique salt), and the exact IST "
            "timestamp and policy version of your privacy consent. Within your workspace, we store the "
            "custom test transaction rows, PNG/JPG/PDF evidence attachments, dispute claim narratives, "
            "Gemini triage assessments, human-in-the-loop (HITL) approval logs, and Q&A copilot transcripts "
            "that you create."
        ),
    },
    {
        "heading": "2. AI Model Processing, Training & Verification Usage",
        "body": (
            "To perform autonomous dispute triage, FinGuard AI transmits your selected case context, "
            "linked account ledger rows, claim narratives, and attached multimodal evidence files (receipts, "
            "invoices, bank statements, and payment screenshots) to Google Gemini 4 foundation models "
            "(gemini-4-hydrogen, gemini-helium, and gemini-4-neon) via the unified Interactions API. "
            "By accepting this policy, you acknowledge and consent that submitted test data, prompts, "
            "multimodal attachments, and evaluation feedback may be processed for automated fraud "
            "verification, explainable risk scoring, grounded analyst Q&A, and AI model training, "
            "benchmarking, safety evaluation, and service improvement purposes."
        ),
    },
    {
        "heading": "3. Synthetic & Authorized Test Data Responsibility",
        "body": (
            "FinGuard AI is an investigation and evaluation workspace designed for synthetic, redacted, or "
            "explicitly authorized test banking datasets. You represent that you have full authorization to "
            "upload any transaction files or evidence documents submitted to your workspace, and you agree "
            "not to upload live unredacted payment card numbers (PAN), CVV/CVC codes, UPI MPINs, OTPs, "
            "government identity numbers, or confidential customer records."
        ),
    },
    {
        "heading": "4. Workspace Isolation & Instant Data Reset Rights",
        "body": (
            "Shared baseline records (304 synthetic transactions, 12 dispute cases, and 6 reference evidence "
            "files) are read-only across accounts. Every custom transaction, uploaded evidence document "
            "(stored in private Cloud Storage or scoped local storage), custom case, case evidence override, "
            "triage run, HITL decision, and Q&A message is isolated to your authenticated user_id. You may "
            "invoke Reset Workspace from the header menu or API at any time to immediately purge all custom "
            "records and uploaded evidence files associated with your account."
        ),
    },
]


def get_privacy_policy_payload() -> dict[str, Any]:
    """Return the structured Privacy Policy document for GET /api/auth/privacy-policy."""
    return {
        "version": PRIVACY_POLICY_VERSION,
        "effective_date": EFFECTIVE_DATE,
        "title": PRIVACY_POLICY_TITLE,
        "summary_points": list(PRIVACY_SUMMARY_POINTS),
        "sections": [dict(section) for section in PRIVACY_SECTIONS],
        "consent_checkbox_label": CONSENT_CHECKBOX_LABEL,
    }
