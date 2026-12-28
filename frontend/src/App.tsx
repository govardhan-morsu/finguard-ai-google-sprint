import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Plus, Shield } from 'lucide-react';
import {
  ApiError,
  askCaseCopilot,
  fetchAuthMe,
  fetchCaseDetail,
  fetchCases,
  fetchHealth,
  logoutUser,
  resetWorkspace,
  runCaseTriage,
  setUnauthorizedHandler,
  submitActionDecision,
  uploadCustomCase,
} from './api';
import { AuthConsentGate } from './components/AuthConsentGate';
import { CaseHeaderCard } from './components/CaseHeaderCard';
import { CaseQueue } from './components/CaseQueue';
import { DataEvidenceStudio } from './components/DataEvidenceStudio';
import { EvidenceViewer } from './components/EvidenceViewer';
import { Header } from './components/Header';
import { RiskAssessmentPanel } from './components/RiskAssessmentPanel';
import { RightColumnTabs, type RightTab } from './components/RightColumnTabs';
import { TransactionHistoryTable } from './components/TransactionHistoryTable';
import { UploadCaseModal } from './components/UploadCaseModal';
import type {
  ApprovalDecision,
  AuthTokenResponse,
  CaseDetail,
  CaseSummary,
  DataScope,
  HealthResponse,
  QAMessage,
  QueueFilter,
  UploadCustomCasePayload,
  UserProfile,
  WorkspaceStats,
  WorkspaceView,
} from './types';

const TRIAGE_501_MESSAGE =
  'Gemini AI triage endpoint is not currently enabled on this server (HTTP 501). You can still inspect cases, evidence, ledger history, and custom uploads.';

export default function App() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [workspaceStats, setWorkspaceStats] = useState<WorkspaceStats | null>(null);

  const [activeView, setActiveView] = useState<WorkspaceView>('triage');
  const [dataScope, setDataScope] = useState<DataScope>('all');
  const [focusComposerSignal, setFocusComposerSignal] = useState(0);

  const [cases, setCases] = useState<CaseSummary[]>([]);
  const [casesLoading, setCasesLoading] = useState(false);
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

  // Clear session state on HTTP 401 from any protected API call
  useEffect(() => {
    setUnauthorizedHandler(() => {
      setUser(null);
      setWorkspaceStats(null);
      setCases([]);
      setSelectedCaseId(null);
      setCaseDetail(null);
    });
    return () => setUnauthorizedHandler(null);
  }, []);

  const refreshWorkspaceStats = useCallback(async () => {
    try {
      const me = await fetchAuthMe();
      setUser(me.user);
      setWorkspaceStats(me.workspace_stats);
    } catch {
      // Handled via unauthorized listener if expired
    }
  }, []);

  const loadCaseDetail = useCallback(async (caseId: string) => {
    setDetailLoading(true);
    setLoadError(null);
    setTriageInfoBanner(null);
    setTriageError(null);
    setActionInfoBanner(null);
    setActionError(null);
    try {
      const detail = await fetchCaseDetail(caseId);
      setCaseDetail(detail);
      if (Array.isArray(detail.qa_history)) {
        const normalized: QAMessage[] = detail.qa_history.map((m) => ({
          id: m.id,
          role: m.role,
          text: m.text,
          model_used: m.model_used,
          latency_ms: m.latency_ms,
          timestamp: m.timestamp || m.timestamp_ist || '',
        }));
        setQaByCase((prev) => ({
          ...prev,
          [caseId]: normalized,
        }));
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to load case details.');
    } finally {
      setDetailLoading(false);
    }
  }, []);

  // Initial boot: fetch public /health and restore session if present
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const healthPromise = fetchHealth().catch(() => null);
        const mePromise = fetchAuthMe().catch(() => null);
        const [healthData, meData] = await Promise.all([healthPromise, mePromise]);
        if (!active) return;
        if (healthData) setHealth(healthData);
        if (meData && meData.user) {
          setUser(meData.user);
          setWorkspaceStats(meData.workspace_stats);
        }
      } finally {
        if (active) setAuthChecking(false);
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  // Load cases whenever user or dataScope changes
  const loadScopedCases = useCallback(
    async (scope: DataScope, preferredCaseId?: string | null) => {
      setCasesLoading(true);
      setLoadError(null);
      try {
        const casesData = await fetchCases(scope);
        setCases(casesData.cases);

        if (casesData.cases.length === 0) {
          setSelectedCaseId(null);
          setCaseDetail(null);
          return;
        }

        const targetCase =
          (preferredCaseId && casesData.cases.find((c) => c.case_id === preferredCaseId)) ||
          casesData.cases.find((c) => c.case_id === 'CASE-001') ||
          casesData.cases[0];

        if (targetCase) {
          setSelectedCaseId(targetCase.case_id);
          await loadCaseDetail(targetCase.case_id);
        }
      } catch (err) {
        setLoadError(
          err instanceof Error
            ? err.message
            : 'Unable to reach FinGuard API. Ensure FastAPI backend is running.',
        );
      } finally {
        setCasesLoading(false);
      }
    },
    [loadCaseDetail],
  );

  useEffect(() => {
    if (!user) return;
    void loadScopedCases(dataScope, selectedCaseId);
    // Intentionally trigger on user login and dataScope switches
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.user_id, dataScope]);

  const handleAuthenticated = async (auth: AuthTokenResponse) => {
    setUser(auth.user);
    setActiveView('triage');
    setDataScope('all');
    try {
      const [healthData, meData] = await Promise.all([
        fetchHealth().catch(() => null),
        fetchAuthMe().catch(() => null),
      ]);
      if (healthData) setHealth(healthData);
      if (meData) setWorkspaceStats(meData.workspace_stats);
    } catch {
      // Non-blocking
    }
  };

  const handleLogout = async () => {
    await logoutUser();
    setUser(null);
    setWorkspaceStats(null);
    setCases([]);
    setSelectedCaseId(null);
    setCaseDetail(null);
    setQaByCase({});
  };

  const handleResetWorkspace = async () => {
    await resetWorkspace();
    setQaByCase({});
    setDataScope('all');
    setActiveView('triage');
    await Promise.all([refreshWorkspaceStats(), loadScopedCases('all', 'CASE-001')]);
  };

  const handleRaiseDispute = () => {
    setActiveView('studio');
    setFocusComposerSignal((n) => n + 1);
  };

  const handleStudioCaseCreated = async (created: CaseSummary) => {
    if (dataScope === 'baseline') {
      setDataScope('all');
    }
    setActiveFilter('all');
    setSearchQuery('');
    setActiveView('triage');
    await Promise.all([
      refreshWorkspaceStats(),
      loadScopedCases(dataScope === 'baseline' ? 'all' : dataScope, created.case_id),
    ]);
  };

  const handleSelectCase = (caseId: string) => {
    if (caseId === selectedCaseId) return;
    setSelectedCaseId(caseId);
    void loadCaseDetail(caseId);
  };

  const handleCaseDetailUpdated = (updated: CaseDetail) => {
    setCaseDetail(updated);
    setCases((prev) =>
      prev.map((c) =>
        c.case_id === updated.case_id
          ? {
              ...c,
              evidence_files: updated.evidence_files,
              evidence_urls: updated.evidence_urls,
            }
          : c,
      ),
    );
    void refreshWorkspaceStats();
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
        setTriageInfoBanner(TRIAGE_501_MESSAGE);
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
          'HITL action approvals endpoint is not currently enabled on this server (HTTP 501).',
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
            ? 'Grounded Gemini Q&A Copilot endpoint is not currently enabled on this server (HTTP 501).'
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
    setActiveFilter('all');
    setSearchQuery('');
    setSelectedCaseId(created.case_id);
    await Promise.all([loadCaseDetail(created.case_id), refreshWorkspaceStats()]);
  };

  if (authChecking) {
    return (
      <div className="flex min-h-[100dvh] flex-col bg-[#FAFAFA]">
        <div className="h-14 border-b border-[#E4E4E7] bg-white" />
        <div className="mx-auto w-full max-w-[1380px] space-y-4 px-4 py-8 sm:px-6 lg:px-8">
          <div className="fg-skeleton h-40 rounded-xl border border-[#E4E4E7]" />
          <div className="fg-skeleton h-64 rounded-xl border border-[#E4E4E7]" />
        </div>
      </div>
    );
  }

  if (!user) {
    return <AuthConsentGate health={health} onAuthenticated={handleAuthenticated} />;
  }

  const currentAuditLog =
    caseDetail?.audit_log && caseDetail.audit_log.length > 0
      ? caseDetail.audit_log
      : caseDetail?.latest_triage?.audit_entries || [];

  const currentProposedActions = caseDetail?.latest_triage?.proposed_actions || [];
  const currentQaMessages = selectedCaseId ? qaByCase[selectedCaseId] || [] : [];

  return (
    <div className="flex min-h-[100dvh] flex-col bg-[#FAFAFA] text-[#18181B]">
      <Header
        health={health}
        user={user}
        workspaceStats={workspaceStats}
        activeView={activeView}
        onChangeView={setActiveView}
        dataScope={dataScope}
        onChangeScope={setDataScope}
        activeModelsUsed={caseDetail?.latest_triage?.models_used ?? null}
        onRaiseDispute={handleRaiseDispute}
        onResetWorkspace={handleResetWorkspace}
        onLogout={handleLogout}
      />

      {loadError && (
        <div className="mx-auto mt-3 w-full max-w-[1640px] px-4 lg:px-5 xl:px-6">
          <div className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-[#BE123C]">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{loadError}</span>
          </div>
        </div>
      )}

      {activeView === 'studio' ? (
        <main className="flex-1">
          <DataEvidenceStudio
            dataScope={dataScope}
            focusComposerSignal={focusComposerSignal}
            onCaseCreated={handleStudioCaseCreated}
            onWorkspaceDataMutated={refreshWorkspaceStats}
          />
        </main>
      ) : (
        <main className="mx-auto grid w-full max-w-[1640px] flex-1 grid-cols-1 gap-4 px-4 py-4 lg:grid-cols-[284px_minmax(0,1fr)_336px] lg:px-5 xl:grid-cols-[300px_minmax(0,1fr)_352px] xl:px-6 2xl:grid-cols-[316px_minmax(0,1fr)_368px]">
          {/* Left Column: Dispute Queue */}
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

          {/* Center Column: Investigation Workspace */}
          <div className="fg-scroll space-y-4 lg:h-[calc(100dvh-118px)] lg:overflow-y-auto lg:pr-1">
            {detailLoading && !caseDetail ? (
              <div className="space-y-4">
                <div className="fg-skeleton h-56 rounded-xl border border-[#E4E4E7]" />
                <div className="fg-skeleton h-64 rounded-xl border border-[#E4E4E7]" />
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
                  caseId={caseDetail.case_id}
                  evidenceFiles={caseDetail.evidence_files}
                  evidenceUrls={caseDetail.evidence_urls}
                  onCaseDetailUpdated={handleCaseDetailUpdated}
                />

                <TransactionHistoryTable
                  transactions={caseDetail.recent_account_transactions}
                  primaryTxnId={caseDetail.primary_txn_id}
                  relatedTxnIds={caseDetail.related_txn_ids}
                  accountId={caseDetail.account_id}
                />
              </>
            ) : (
              <div className="flex h-80 flex-col items-center justify-center rounded-xl border border-dashed border-[#E4E4E7] bg-white p-8 text-center">
                <Shield className="h-8 w-8 text-[#A1A1AA]" />
                <p className="mt-3 text-sm font-semibold text-[#18181B]">
                  {dataScope === 'custom' && cases.length === 0
                    ? 'No custom disputes in your workspace yet'
                    : 'Select a dispute case'}
                </p>
                <p className="mt-1 max-w-md text-xs leading-relaxed text-[#52525B]">
                  {dataScope === 'custom' && cases.length === 0
                    ? 'Open the Data & Evidence Studio to import test transactions, upload receipt or PDF evidence, and raise a new dispute.'
                    : 'Choose any case from the left queue to inspect evidence, ledger records, and run Gemini AI triage.'}
                </p>
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={handleRaiseDispute}
                    className="fg-interactive fg-btn-press inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#0F766E] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#115E59]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Open Data &amp; Evidence Studio</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setUploadOpen(true)}
                    className="fg-interactive cursor-pointer rounded-lg border border-[#E4E4E7] bg-white px-3.5 py-2 text-xs font-medium text-[#18181B] hover:bg-[#F4F4F5]"
                  >
                    Quick single-case upload
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Right Column: HITL Actions, Audit Trail & Ask AI Copilot */}
          <RightColumnTabs
            caseId={selectedCaseId || 'N/A'}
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
      )}

      {/* Footer Disclaimer */}
      <footer className="border-t border-[#E4E4E7] bg-white px-4 py-2 text-center text-xs text-[#52525B]">
        Synthetic test dataset and isolated workspace. Do not upload live customer PAN, CVV, or
        unredacted banking credentials.
      </footer>

      {/* Quick Custom Case Modal */}
      <UploadCaseModal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onSubmit={handleUploadCustomCase}
      />
    </div>
  );
}
