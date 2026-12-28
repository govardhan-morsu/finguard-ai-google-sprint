export type PriorityLevel = 'LOW' | 'MEDIUM' | 'HIGH';
export type RiskBand = 'LOW' | 'MEDIUM' | 'HIGH';
export type EvidenceStatus = 'MATCH' | 'MISMATCH' | 'TAMPERED' | 'PHISHING_INDICATOR';
export type ToolName =
  | 'freeze_card'
  | 'initiate_chargeback'
  | 'auto_resolve'
  | 'escalate_to_analyst'
  | 'generate_case_brief';
export type ActionStatus = 'pending_approval' | 'auto_executed' | 'approved' | 'rejected';
export type ApprovalDecision = 'approve' | 'reject';
export type DataScope = 'all' | 'custom' | 'baseline';
export type WorkspaceView = 'triage' | 'studio';

export interface ModelRouting {
  fast: string;
  primary: string;
  orchestrator: string;
}

export interface HealthResponse {
  status: string;
  version?: string;
  mock_mode: boolean;
  has_gemini_api_key: boolean;
  db_backend?: string;
  gcs_bucket_configured?: boolean;
  model_routing: ModelRouting;
  cases_loaded: number;
  evidence_files_loaded: number;
  transactions_loaded: number;
}

export interface PrivacyPolicySection {
  heading: string;
  body: string;
}

export interface PrivacyPolicyResponse {
  version: string;
  effective_date: string;
  title: string;
  summary_points: string[];
  sections: PrivacyPolicySection[];
  consent_checkbox_label: string;
}

export interface UserProfile {
  user_id: string;
  email: string;
  display_name: string;
  organization?: string;
  is_demo?: boolean;
  privacy_consent_accepted: boolean;
  privacy_policy_version: string;
  privacy_consented_at_ist?: string;
  created_at_ist?: string;
}

export interface WorkspaceStats {
  baseline_cases: number;
  custom_cases: number;
  baseline_transactions: number;
  custom_transactions: number;
  baseline_evidences: number;
  custom_evidences: number;
}

export interface AuthTokenResponse {
  access_token: string;
  token_type: string;
  user: UserProfile;
}

export interface AuthMeResponse {
  user: UserProfile;
  workspace_stats: WorkspaceStats;
}

export interface SignupPayload {
  email: string;
  password: string;
  display_name: string;
  organization?: string;
  privacy_consent_accepted: boolean;
  privacy_policy_version: string;
}

export interface LoginPayload {
  email: string;
  password: string;
}

export interface DemoSessionPayload {
  display_name?: string;
  privacy_consent_accepted: boolean;
  privacy_policy_version: string;
}

export interface Transaction {
  txn_id: string;
  account_id: string;
  account_holder: string;
  segment: string;
  timestamp_ist: string;
  amount_inr: number;
  channel: string;
  merchant_name: string;
  mcc?: string;
  mcc_category?: string;
  city?: string;
  device_id?: string;
  ip_geo?: string;
  status?: string;
  is_synthetic?: boolean;
  is_custom?: boolean;
}

export interface TransactionCreatePayload {
  txn_id?: string;
  account_id: string;
  account_holder: string;
  segment: string;
  timestamp_ist?: string;
  amount_inr: number;
  channel: string;
  merchant_name: string;
  mcc?: string;
  mcc_category?: string;
  city?: string;
  device_id?: string;
  ip_geo?: string;
  status?: string;
}

export interface TransactionListResponse {
  count: number;
  total_matching: number;
  transactions: Transaction[];
}

export interface TransactionUploadResponse {
  imported_count: number;
  skipped_count: number;
  errors: string[];
  transactions: Transaction[];
}

export interface EvidenceItem {
  evidence_id: string;
  filename: string;
  original_name: string;
  mime_type: string;
  size_bytes: number;
  sha256: string;
  doc_type: string;
  notes: string;
  uploaded_at_ist: string;
  url: string;
  is_custom: boolean;
}

export interface EvidenceListResponse {
  count: number;
  evidences: EvidenceItem[];
}

export interface EvidenceUploadResponse {
  uploaded_count: number;
  evidences: EvidenceItem[];
}

export interface CreateDisputePayload {
  title: string;
  primary_txn_id: string;
  related_txn_ids: string[];
  claimed_amount_inr?: number;
  customer_claim: string;
  evidence_filenames: string[];
}

export interface CaseSummary {
  case_id: string;
  title: string;
  account_id: string;
  account_holder: string;
  segment: string;
  primary_txn_id?: string;
  related_txn_ids?: string[];
  channel: string;
  amount_inr: number;
  claimed_amount_inr: number;
  merchant_name: string;
  timestamp_ist: string;
  customer_claim: string;
  evidence_files: string[];
  evidence_urls: string[];
  triage_status: 'pending' | 'triaged';
  latest_score: number | null;
  latest_band: RiskBand | null;
  is_synthetic?: boolean;
  is_custom?: boolean;
}

export interface PreTriageResult {
  channel: string;
  likely_fraud_pattern: string;
  priority: PriorityLevel;
  needs_deep_evidence: boolean;
  confidence: number;
  one_line_summary: string;
}

export interface RiskSignal {
  rule_id: string;
  title: string;
  detail: string;
  score_impact: number;
}

export interface EvidenceFinding {
  file: string;
  status: EvidenceStatus;
  detail: string;
  ledger_value?: string | null;
  evidence_value?: string | null;
}

export interface FinGuardRiskAssessment {
  case_id: string;
  score: number;
  band: RiskBand;
  confidence: number;
  summary: string;
  signals: RiskSignal[];
  evidence_findings: EvidenceFinding[];
  reasoning_trace: string[];
  recommended_action: ToolName;
}

export interface ProposedAction {
  action_id: string;
  tool_name: ToolName;
  arguments: Record<string, unknown>;
  rationale: string;
  requires_approval: boolean;
  status: ActionStatus;
}

export interface AuditEntry {
  entry_id: string;
  case_id: string;
  timestamp_ist: string;
  actor: string;
  action: string;
  decision: string;
  details: Record<string, unknown>;
  case_brief?: string | null;
}

export interface ModelsUsed {
  pretriage?: string;
  assessment?: string;
  actions?: string;
  fallback_triggered?: boolean;
  fallback_reason?: string | null;
  escalated_to_orchestrator?: boolean;
  [key: string]: unknown;
}

export interface TriageResponse {
  case_id: string;
  mock_mode: boolean;
  pretriage: PreTriageResult;
  assessment: FinGuardRiskAssessment;
  proposed_actions: ProposedAction[];
  audit_entries: AuditEntry[];
  models_used: ModelsUsed;
  latency_ms: Record<string, number>;
}

export interface QAMessage {
  id: string;
  role: 'user' | 'assistant' | 'info';
  text: string;
  model_used?: string;
  latency_ms?: number;
  timestamp: string;
  timestamp_ist?: string;
}

export interface CaseDetail extends CaseSummary {
  primary_transaction: Transaction | null;
  related_transactions: Transaction[];
  recent_account_transactions: Transaction[];
  latest_triage: TriageResponse | null;
  audit_log: AuditEntry[];
  qa_history?: QAMessage[];
}

export interface CaseListResponse {
  count: number;
  cases: CaseSummary[];
}

export interface ApprovalRequestPayload {
  action_id: string;
  decision: ApprovalDecision;
  analyst_note?: string;
}

export interface QAResponse {
  case_id: string;
  question: string;
  answer: string;
  model_used: string;
  latency_ms: number;
}

export interface UploadCustomCasePayload {
  title: string;
  account_holder: string;
  segment: string;
  channel: string;
  amount_inr: number;
  claimed_amount_inr?: number;
  merchant_name: string;
  customer_claim: string;
  file?: File | null;
}

export type QueueFilter = 'all' | 'with_evidence' | 'card' | 'upi' | 'sme_neft';
