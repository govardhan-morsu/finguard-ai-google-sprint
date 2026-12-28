import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Shield } from 'lucide-react';
import {
  ApiError,
  askCaseCopilot,
  fetchCaseDetail,
  fetchCases,
  fetchHealth,
  runCaseTriage,
  submitActionDecision,
  uploadCustomCase,
} from './api';
import { CaseHeaderCard } from './components/CaseHeaderCard';
import { CaseQueue } from './components/CaseQueue';
import { EvidenceViewer } from './components/EvidenceViewer';
import { Header } from './components/Header';
import { RiskAssessmentPanel } from './components/RiskAssessmentPanel';
import { RightColumnTabs, type RightTab } from './components/RightColumnTabs';
import { TransactionHistoryTable } from './components/TransactionHistoryTable';
import { UploadCaseModal } from './components/UploadCaseModal';
import type {
  ApprovalDecision,
  CaseDetail,
  CaseSummary,
  HealthResponse,
  QAMessage,
  QueueFilter,
  UploadCustomCasePayload,
} from './types';

const PHASE_1_INFO_MESSAGE =
  'Gemini AI triage engine will be activated in Phase 2 — you can inspect all 12 cases, multimodal evidence, ledger history, and custom uploads now.';

export default function App() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [cases, setCases] = useState<CaseSummary[]>([]);
  const [casesLoading, setCasesLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [selectedCaseId, setSelectedCaseId] = useState<string | null>(null);
  const [caseDetail, setCaseDetail] = useState<CaseDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<QueueFilter>('all');
  const [rightTab, setRightTab] = useState<RightTab>('actions');

  const [triageLoading, setTriageLoading] = useState(false);
  const [triageStepIndex, setTriageStepIndex] = useState(0);
  const [triageInfoBanner, setTriageInfoBanner] = useState<string | null>(null);
  const [triageError, setTriageError] = useState<string | null>(null);

  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);
  const [actionInfoBanner, setActionInfoBanner] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [qaByCase, setQaByCase] = useState<Record<string, QAMessage[]>>({});
  const [qaLoading, setQaLoading] = useState(false);

  const [uploadOpen, setUploadOpen] = useState(false);

  const loadCaseDetail = useCallback(async (caseId: string) => {
    setDetailLoading(true);
    setTriageInfoBanner(null);
    setTriageError(null);
    setActionInfoBanner(null);
    setActionError(null);
    try {
      const detail = await fetchCaseDetail(caseId);
      setCaseDetail(detail);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to load case details.');
    } finally {
      setDetailLoading(false);
    }
  }, []);

  // Initial load: health + cases
  useEffect(() => {
    let active = true;
    (async () => {
      setCasesLoading(true);
      setLoadError(null);
      try {
        const [healthData, casesData] = await Promise.all([fetchHealth(), fetchCases()]);
        if (!active) return;
        setHealth(healthData);
        setCases(casesData.cases);

        const defaultCase =
          casesData.cases.find((c) => c.case_id === 'CASE-001') || casesData.cases[0] || null;
        if (defaultCase) {
          setSelectedCaseId(defaultCase.case_id);
          await loadCaseDetail(defaultCase.case_id);
        }
      } catch (err) {
        if (!active) return;
        setLoadError(
          err instanceof Error
            ? err.message
            : 'Unable to reach FinGuard API. Ensure FastAPI backend is running.',
        );
      } finally {
        if (active) setCasesLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [loadCaseDetail]);

  const handleSelectCase = (caseId: string) => {
    if (caseId === selectedCaseId) return;
    setSelectedCaseId(caseId);
    void loadCaseDetail(caseId);
  };

  const handleRunTriage = async () => {
    if (!selectedCaseId || triageLoading) return;
    setTriageLoading(true);
    setTriageStepIndex(0);
    setTriageInfoBanner(null);
    setTriageError(null);

    const stepTimer1 = window.setTimeout(() => setTriageStepIndex(1), 2200);
    const stepTimer2 = window.setTimeout(() => setTriageStepIndex(2), 5500);

    try {
      const result = await runCaseTriage(selectedCaseId);
      // Sync detail and case list
      const updatedDetail = await fetchCaseDetail(selectedCaseId);
      setCaseDetail(updatedDetail);
      setCases((prev) =>
        prev.map((c) =>
          c.case_id === selectedCaseId
            ? {
                ...c,
                triage_status: 'triaged',
                latest_score: result.assessment.score,
                latest_band: result.assessment.band,
              }
            : c,
        ),
      );
      setRightTab('actions');
    } catch (err) {
      if (err instanceof ApiError && err.isNotImplemented) {
        setTriageInfoBanner(PHASE_1_INFO_MESSAGE);
      } else {
        setTriageError(
          err instanceof Error ? err.message : 'Unexpected error while running Gemini triage.',
        );
      }
    } finally {
      window.clearTimeout(stepTimer1);
      window.clearTimeout(stepTimer2);
      setTriageLoading(false);
    }
  };

  const handleDecideAction = async (
    actionId: string,
    decision: ApprovalDecision,
    analystNote?: string,
  ) => {
    if (!selectedCaseId || actionLoadingId) return;
    setActionLoadingId(actionId);
    setActionInfoBanner(null);
    setActionError(null);

    try {
      await submitActionDecision(selectedCaseId, {
        action_id: actionId,
        decision,
        analyst_note: analystNote,
      });
      const updatedDetail = await fetchCaseDetail(selectedCaseId);
      setCaseDetail(updatedDetail);
    } catch (err) {
      if (err instanceof ApiError && err.isNotImplemented) {
        setActionInfoBanner(
          'HITL action approvals will be enabled in Phase 2 alongside live Gemini tool execution.',
        );
      } else {
        setActionError(err instanceof Error ? err.message : 'Unable to submit decision.');
      }
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleAskQuestion = async (question: string) => {
    if (!selectedCaseId || qaLoading) return;
    const caseId = selectedCaseId;
    const userMsg: QAMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      text: question,
      timestamp: new Date().toISOString(),
    };

    setQaByCase((prev) => ({
      ...prev,
      [caseId]: [...(prev[caseId] || []), userMsg],
    }));
    setQaLoading(true);

    try {
      const response = await askCaseCopilot(caseId, question);
      const botMsg: QAMessage = {
        id: `bot-${Date.now()}`,
        role: 'assistant',
        text: response.answer,
        model_used: response.model_used,
        latency_ms: response.latency_ms,
        timestamp: new Date().toISOString(),
      };
      setQaByCase((prev) => ({
        ...prev,
        [caseId]: [...(prev[caseId] || []), botMsg],
      }));
    } catch (err) {
      const infoMsg: QAMessage = {
        id: `info-${Date.now()}`,
        role: 'info',
        text:
          err instanceof ApiError && err.isNotImplemented
            ? 'Grounded Gemini Q&A Copilot will be activated in Phase 2. Once live, it answers questions citing exact INR amounts, TXN IDs, evidence findings, and RULE-* policy IDs.'
            : err instanceof Error
              ? err.message
              : 'Unable to reach Q&A copilot right now.',
        timestamp: new Date().toISOString(),
      };
      setQaByCase((prev) => ({
        ...prev,
        [caseId]: [...(prev[caseId] || []), infoMsg],
      }));
    } finally {
      setQaLoading(false);
    }
  };

  const handleUploadCustomCase = async (payload: UploadCustomCasePayload) => {
    const created = await uploadCustomCase(payload);
    setCases((prev) => [created, ...prev]);
    setHealth((prev) => (prev ? { ...prev, cases_loaded: prev.cases_loaded + 1 } : prev));
    setActiveFilter('all');
    setSearchQuery('');
    setSelectedCaseId(created.case_id);
    await loadCaseDetail(created.case_id);
  };

  const currentAuditLog =
    caseDetail?.audit_log && caseDetail.audit_log.length > 0
      ? caseDetail.audit_log
      : caseDetail?.latest_triage?.audit_entries || [];

  const currentProposedActions = caseDetail?.latest_triage?.proposed_actions || [];
  const currentQaMessages = selectedCaseId ? qaByCase[selectedCaseId] || [] : [];

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900">
      <Header
        health={health}
        activeModelsUsed={caseDetail?.latest_triage?.models_used ?? null}
        onOpenUpload={() => setUploadOpen(true)}
      />

      {loadError && (
        <div className="mx-auto mt-3 w-full max-w-[1600px] px-4 lg:px-6">
          <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-800">
            <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />
            <span>{loadError}</span>
          </div>
        </div>
      )}

      {/* Main 3-Column Analyst Workspace */}
      <main className="mx-auto grid w-full max-w-[1600px] flex-1 grid-cols-1 gap-4 px-4 py-4 lg:grid-cols-[276px_minmax(0,1fr)_328px] lg:px-5 xl:grid-cols-[292px_minmax(0,1fr)_344px] xl:px-6 2xl:grid-cols-[308px_minmax(0,1fr)_360px]">
        {/* Left Column — Dispute Queue */}
        <CaseQueue
          cases={cases}
          selectedCaseId={selectedCaseId}
          searchQuery={searchQuery}
          activeFilter={activeFilter}
          loading={casesLoading}
          onSelectCase={handleSelectCase}
          onSearchChange={setSearchQuery}
          onFilterChange={setActiveFilter}
        />

        {/* Center Column — Investigation Workspace */}
        <div className="fg-scroll space-y-4 lg:h-[calc(100vh-118px)] lg:overflow-y-auto lg:pr-1">
          {detailLoading && !caseDetail ? (
            <div className="space-y-4">
              <div className="h-56 animate-pulse rounded-2xl border border-slate-200 bg-white" />
              <div className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white" />
            </div>
          ) : caseDetail ? (
            <>
              <CaseHeaderCard
                caseDetail={caseDetail}
                triageLoading={triageLoading}
                triageStepIndex={triageStepIndex}
                triageInfoBanner={triageInfoBanner}
                triageError={triageError}
                onRunTriage={handleRunTriage}
              />

              {caseDetail.latest_triage && (
                <RiskAssessmentPanel triage={caseDetail.latest_triage} />
              )}

              <EvidenceViewer
                evidenceFiles={caseDetail.evidence_files}
                evidenceUrls={caseDetail.evidence_urls}
              />

              <TransactionHistoryTable
                transactions={caseDetail.recent_account_transactions}
                primaryTxnId={caseDetail.primary_txn_id}
                relatedTxnIds={caseDetail.related_txn_ids}
                accountId={caseDetail.account_id}
              />
            </>
          ) : (
            <div className="flex h-80 flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-white p-8 text-center">
              <Shield className="h-8 w-8 text-slate-300" />
              <p className="mt-3 text-sm font-semibold text-slate-700">Select a dispute case</p>
              <p className="mt-1 text-xs text-slate-500">
                Choose any case from the left queue to inspect evidence, ledger records, and run
                Gemini AI triage.
              </p>
            </div>
          )}
        </div>

        {/* Right Column — HITL Actions, Audit Trail & Ask AI Copilot */}
        <RightColumnTabs
          caseId={selectedCaseId || '—'}
          activeTab={rightTab}
          onTabChange={setRightTab}
          proposedActions={currentProposedActions}
          auditLog={currentAuditLog}
          assessmentScore={caseDetail?.latest_triage?.assessment.score ?? null}
          actionLoadingId={actionLoadingId}
          actionInfoBanner={actionInfoBanner}
          actionError={actionError}
          onDecideAction={handleDecideAction}
          qaMessages={currentQaMessages}
          qaLoading={qaLoading}
          onAskQuestion={handleAskQuestion}
        />
      </main>

      {/* Subtle Footer Disclaimer */}
      <footer className="border-t border-slate-200/80 bg-white px-4 py-2 text-center text-[11px] text-slate-500">
        Synthetic demo dataset — no real customer or banking data.
      </footer>

      {/* Upload Custom Case Modal */}
      <UploadCaseModal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onSubmit={handleUploadCustomCase}
      />
    </div>
  );
}
