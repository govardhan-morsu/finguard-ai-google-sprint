"""Pydantic v2 schemas for FinGuard AI v2.0 auth, privacy, Data Studio, triage, HITL, and Q&A."""

from __future__ import annotations

from typing import Any, Literal, Optional

from pydantic import BaseModel, Field

from .privacy_policy import PRIVACY_POLICY_VERSION

PriorityLevel = Literal["LOW", "MEDIUM", "HIGH"]
RiskBand = Literal["LOW", "MEDIUM", "HIGH"]
EvidenceStatus = Literal["MATCH", "MISMATCH", "TAMPERED", "PHISHING_INDICATOR"]
ToolName = Literal[
    "freeze_card",
    "initiate_chargeback",
    "auto_resolve",
    "escalate_to_analyst",
    "generate_case_brief",
]
ActionStatus = Literal["pending_approval", "auto_executed", "approved", "rejected"]
ApprovalDecision = Literal["approve", "reject"]
DataScope = Literal["all", "custom", "baseline"]


# ---------------------------------------------------------------------------
# Auth & Privacy Policy Schemas
# ---------------------------------------------------------------------------


class PrivacyPolicySection(BaseModel):
    """Individual section of the FinGuard AI Privacy Policy."""

    heading: str
    body: str


class PrivacyPolicyResponse(BaseModel):
    """Structured Privacy Policy & AI consent payload."""

    version: str
    effective_date: str
    title: str
    summary_points: list[str]
    sections: list[PrivacyPolicySection]
    consent_checkbox_label: str


class SignupRequest(BaseModel):
    """Account registration payload requiring explicit Privacy Policy consent."""

    email: str = Field(..., min_length=3, description="User email address.")
    password: str = Field(..., min_length=6, description="Account password (at least 6 characters).")
    display_name: str = Field(..., min_length=1, description="Analyst display name.")
    organization: str = Field(default="", description="Optional institution or team name.")
    privacy_consent_accepted: bool = Field(
        default=False,
        description="Must be True to register an account.",
    )
    privacy_policy_version: str = Field(
        default=PRIVACY_POLICY_VERSION,
        description="Version of the Privacy Policy accepted by the user.",
    )


class LoginRequest(BaseModel):
    """Email + password sign-in payload."""

    email: str = Field(..., min_length=3)
    password: str = Field(..., min_length=1)


class DemoSessionRequest(BaseModel):
    """1-click isolated Demo Analyst workspace request requiring explicit privacy consent."""

    display_name: str = Field(default="Demo Fraud Analyst")
    privacy_consent_accepted: bool = Field(default=False)
    privacy_policy_version: str = Field(default=PRIVACY_POLICY_VERSION)


class UserProfile(BaseModel):
    """Public user profile returned to authenticated sessions."""

    user_id: str
    email: str
    display_name: str
    organization: str = ""
    is_demo: bool = False
    privacy_consent_accepted: bool
    privacy_policy_version: str
    privacy_consented_at_ist: str
    created_at_ist: str


class AuthTokenResponse(BaseModel):
    """JWT authentication response returned on signup, login, and demo launch."""

    access_token: str
    token_type: str = "bearer"
    user: UserProfile


class WorkspaceStats(BaseModel):
    """Per-user workspace entity counts across baseline and custom scopes."""

    baseline_cases: int
    custom_cases: int
    baseline_transactions: int
    custom_transactions: int
    baseline_evidences: int
    custom_evidences: int


class MeResponse(BaseModel):
    """Authenticated session profile and workspace inventory counts."""

    user: UserProfile
    workspace_stats: WorkspaceStats


# ---------------------------------------------------------------------------
# Data & Evidence Studio Schemas
# ---------------------------------------------------------------------------


class TransactionCreateRequest(BaseModel):
    """Real-time single test transaction creation payload."""

    txn_id: Optional[str] = Field(default=None, description="Optional custom TXN-* identifier.")
    account_id: str = Field(..., min_length=1, description="Account ID (e.g., ACC-1003 or ACC-TEST-01).")
    account_holder: str = Field(..., min_length=1, description="Account holder full name.")
    segment: str = Field(default="Retail", description="Customer segment (Retail or SME).")
    timestamp_ist: Optional[str] = Field(default=None, description="ISO-8601 IST timestamp (+05:30).")
    amount_inr: float = Field(..., gt=0, description="Transaction amount in INR (> 0).")
    channel: str = Field(..., min_length=1, description="Payment rail (CARD_POS, CARD_ECOM, UPI, NEFT).")
    merchant_name: str = Field(..., min_length=1, description="Merchant or beneficiary name.")
    mcc: str = Field(default="5999", description="4-digit Merchant Category Code.")
    mcc_category: str = Field(default="General Merchandise", description="Human-readable MCC category.")
    city: str = Field(default="Hyderabad", description="Transaction city or origin.")
    device_id: Optional[str] = Field(default=None, description="Device fingerprint identifier.")
    ip_geo: Optional[str] = Field(default=None, description="IP address and geolocation label.")
    status: str = Field(default="SETTLED", description="Ledger posting status (SETTLED, POSTED, DISPUTED).")


class TransactionBulkUploadResponse(BaseModel):
    """Summary returned after bulk CSV/JSON transaction import."""

    imported_count: int
    skipped_count: int
    errors: list[str]
    transactions: list[dict[str, Any]]


class EvidenceRecord(BaseModel):
    """Metadata record for a baseline or user-uploaded evidence file."""

    evidence_id: str
    filename: str
    original_name: str
    mime_type: str
    size_bytes: int
    sha256: str
    doc_type: str
    notes: str = ""
    uploaded_at_ist: str
    url: str
    is_custom: bool


class CreateDisputeCaseRequest(BaseModel):
    """Payload to raise a new persistent dispute case linked to real ledger transactions."""

    title: str = Field(..., min_length=1, description="Short descriptive dispute case title.")
    primary_txn_id: str = Field(..., min_length=1, description="Primary disputed TXN-* ID from ledger.")
    related_txn_ids: list[str] = Field(
        default_factory=list,
        description="Optional additional related TXN-* IDs on the account.",
    )
    claimed_amount_inr: Optional[float] = Field(
        default=None,
        gt=0,
        description="Customer-claimed dispute amount in INR (defaults to primary transaction amount).",
    )
    customer_claim: str = Field(..., min_length=1, description="Customer dispute claim narrative.")
    evidence_filenames: list[str] = Field(
        default_factory=list,
        description="List of Evidence Vault filenames to attach to this dispute.",
    )


class AttachEvidenceRequest(BaseModel):
    """Payload to link one or more Evidence Vault files onto an existing dispute case."""

    evidence_filenames: list[str] = Field(..., min_length=1)


class QAMessageRecord(BaseModel):
    """Persisted Q&A chat message for a dispute case."""

    id: str
    case_id: str
    role: Literal["user", "assistant", "info"]
    text: str
    model_used: Optional[str] = None
    latency_ms: Optional[int] = None
    timestamp: str
    timestamp_ist: str


# ---------------------------------------------------------------------------
# Core Gemini 4 Triage, HITL & Audit Schemas
# ---------------------------------------------------------------------------


class PreTriageResult(BaseModel):
    """Fast pre-triage classification produced by gemini-4-hydrogen."""

    channel: str = Field(..., description="Transaction channel (e.g., CARD_POS, CARD_ECOM, UPI, NEFT).")
    likely_fraud_pattern: str = Field(..., description="Concise label for the suspected pattern or legitimate scenario.")
    priority: PriorityLevel = Field(..., description="Initial triage priority: LOW, MEDIUM, or HIGH.")
    needs_deep_evidence: bool = Field(..., description="Whether multimodal evidence cross-verification is needed.")
    confidence: float = Field(..., ge=0.0, le=1.0, description="Model confidence between 0.0 and 1.0.")
    one_line_summary: str = Field(..., description="Single-line analyst summary of the case.")


class RiskSignal(BaseModel):
    """Individual policy-grounded risk signal contributing to the risk score."""

    rule_id: str = Field(..., description="Policy rule ID from policy_rules.md (e.g., RULE-EVID-01).")
    title: str = Field(..., description="Short human-readable title of the triggered signal.")
    detail: str = Field(..., description="Grounded explanation citing exact TXN IDs, amounts, or timestamps.")
    score_impact: int = Field(..., description="Signed integer point impact on the 0-100 risk score.")


class EvidenceFinding(BaseModel):
    """Cross-verification finding comparing an attached file against ledger records."""

    file: str = Field(..., description="Evidence filename examined (e.g., case001_receipt_tampered.png).")
    status: EvidenceStatus = Field(..., description="MATCH, MISMATCH, TAMPERED, or PHISHING_INDICATOR.")
    detail: str = Field(..., description="Grounded comparison detail between evidence and ledger.")
    ledger_value: Optional[str] = Field(default=None, description="Relevant value recorded in the core banking ledger.")
    evidence_value: Optional[str] = Field(default=None, description="Corresponding value observed in the evidence file.")


class FinGuardRiskAssessment(BaseModel):
    """Structured 0-100 explainable risk assessment produced by gemini-helium."""

    case_id: str = Field(..., description="Dispute case identifier (e.g., CASE-001).")
    score: int = Field(..., ge=0, le=100, description="Explainable risk score from 0 to 100.")
    band: RiskBand = Field(..., description="Risk band: LOW (0-30), MEDIUM (31-69), or HIGH (70-100).")
    confidence: float = Field(..., ge=0.0, le=1.0, description="Assessment confidence between 0.0 and 1.0.")
    summary: str = Field(..., description="Analyst-grade executive summary of the assessment.")
    signals: list[RiskSignal] = Field(..., description="List of policy signals triggered or cleared.")
    evidence_findings: list[EvidenceFinding] = Field(..., description="Findings from multimodal evidence verification.")
    reasoning_trace: list[str] = Field(..., description="Ordered step-by-step reasoning trace.")
    recommended_action: ToolName = Field(..., description="Primary recommended triage action.")


class ProposedAction(BaseModel):
    """Function-calling action proposed by Gemini for analyst review or low-risk auto-execution."""

    action_id: str = Field(..., description="Unique identifier for this proposed action.")
    tool_name: ToolName = Field(..., description="One of the 5 FinGuard HITL tool names.")
    arguments: dict[str, Any] = Field(..., description="Structured tool arguments returned by function calling.")
    rationale: str = Field(..., description="Policy-grounded rationale for proposing this action.")
    requires_approval: bool = Field(..., description="True if human analyst approval is mandatory before execution.")
    status: ActionStatus = Field(default="pending_approval", description="Current execution lifecycle state.")


class AuditEntry(BaseModel):
    """IST-timestamped audit log entry for every triage decision and HITL approval/rejection."""

    entry_id: str = Field(..., description="Unique identifier for the audit log entry.")
    case_id: str = Field(..., description="Associated dispute case identifier.")
    timestamp_ist: str = Field(..., description="ISO-8601 timestamp in IST (+05:30).")
    actor: str = Field(..., description="Actor who performed the action (e.g., 'analyst', 'finguard-auto').")
    action: str = Field(..., description="Action or tool executed.")
    decision: str = Field(..., description="Outcome/decision recorded (e.g., approved, rejected, auto_executed).")
    details: dict[str, Any] = Field(default_factory=dict, description="Structured metadata for the audit record.")
    case_brief: Optional[str] = Field(default=None, description="Optional auditor-ready case brief text.")


class ApprovalRequest(BaseModel):
    """Analyst approval or rejection payload for a proposed HITL action."""

    action_id: str = Field(..., min_length=1, description="Identifier of the proposed action to approve or reject.")
    decision: ApprovalDecision = Field(..., description="Analyst decision: approve or reject.")
    analyst_note: Optional[str] = Field(default=None, description="Optional note appended to the audit trail.")


class QARequest(BaseModel):
    """Analyst follow-up question for the grounded Q&A copilot."""

    question: str = Field(..., min_length=1, description="Grounded analyst question about the case.")


class QAResponse(BaseModel):
    """Grounded answer returned by the Q&A copilot."""

    case_id: str = Field(..., description="Dispute case identifier.")
    question: str = Field(..., description="Original analyst question.")
    answer: str = Field(..., description="Grounded answer citing exact amounts, TXN IDs, and policy rules.")
    model_used: str = Field(..., description="Actual Gemini model ID used to generate the answer.")
    latency_ms: int = Field(..., ge=0, description="End-to-end latency in milliseconds.")


class TriageResponse(BaseModel):
    """Complete multi-model triage response for a dispute case."""

    case_id: str = Field(..., description="Dispute case identifier.")
    mock_mode: bool = Field(..., description="True when generated in offline MOCK_MODE=1.")
    pretriage: PreTriageResult = Field(..., description="Fast pre-triage result from gemini-4-hydrogen.")
    assessment: FinGuardRiskAssessment = Field(..., description="Structured risk assessment from gemini-helium.")
    proposed_actions: list[ProposedAction] = Field(..., description="Proposed HITL tool calls.")
    audit_entries: list[AuditEntry] = Field(..., description="Audit entries generated during this triage run.")
    models_used: dict[str, Any] = Field(..., description="Actual models used per stage and any fallback metadata.")
    latency_ms: dict[str, int] = Field(..., description="Latency breakdown in milliseconds per stage and total.")
