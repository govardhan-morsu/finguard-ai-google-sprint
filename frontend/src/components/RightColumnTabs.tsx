import { MessageSquareText, ShieldCheck } from 'lucide-react';
import type { ApprovalDecision, AuditEntry, ProposedAction, QAMessage } from '../types';
import { ActionAuditPanel } from './ActionAuditPanel';
import { QACopilotPanel } from './QACopilotPanel';

export type RightTab = 'actions' | 'qa';

interface RightColumnTabsProps {
  caseId: string;
  activeTab: RightTab;
  onTabChange: (tab: RightTab) => void;
  proposedActions: ProposedAction[];
  auditLog: AuditEntry[];
  assessmentScore: number | null;
  actionLoadingId: string | null;
  actionInfoBanner: string | null;
  actionError: string | null;
  onDecideAction: (actionId: string, decision: ApprovalDecision, analystNote?: string) => void;
  qaMessages: QAMessage[];
  qaLoading: boolean;
  onAskQuestion: (question: string) => void;
}

export function RightColumnTabs({
  caseId,
  activeTab,
  onTabChange,
  proposedActions,
  auditLog,
  assessmentScore,
  actionLoadingId,
  actionInfoBanner,
  actionError,
  onDecideAction,
  qaMessages,
  qaLoading,
  onAskQuestion,
}: RightColumnTabsProps) {
  const pendingCount = proposedActions.filter((a) => a.status === 'pending_approval').length;
  const actionsBadge = pendingCount > 0 ? pendingCount : auditLog.length;

  return (
    <aside className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs lg:h-[calc(100vh-118px)]">
      {/* Clean Tab Switcher */}
      <div className="grid grid-cols-2 border-b border-slate-200 bg-slate-50/70 p-1.5">
        <button
          type="button"
          onClick={() => onTabChange('actions')}
          className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition ${
            activeTab === 'actions'
              ? 'bg-white text-indigo-700 shadow-2xs ring-1 ring-slate-200/80'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <ShieldCheck className="h-3.5 w-3.5" />
          <span>Actions &amp; Audit</span>
          {actionsBadge > 0 && (
            <span
              className={`rounded-full px-1.5 py-0.2 text-[10px] font-bold ${
                pendingCount > 0
                  ? 'bg-amber-100 text-amber-800'
                  : 'bg-slate-100 text-slate-600'
              }`}
            >
              {actionsBadge}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => onTabChange('qa')}
          className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition ${
            activeTab === 'qa'
              ? 'bg-white text-indigo-700 shadow-2xs ring-1 ring-slate-200/80'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <MessageSquareText className="h-3.5 w-3.5" />
          <span>Ask AI Copilot</span>
          {qaMessages.length > 0 && (
            <span className="rounded-full bg-indigo-100 px-1.5 py-0.2 text-[10px] font-bold text-indigo-700">
              {qaMessages.length}
            </span>
          )}
        </button>
      </div>

      {/* Tab Body */}
      <div className="fg-scroll flex-1 overflow-y-auto p-4">
        {activeTab === 'actions' ? (
          <ActionAuditPanel
            proposedActions={proposedActions}
            auditLog={auditLog}
            assessmentScore={assessmentScore}
            actionLoadingId={actionLoadingId}
            actionInfoBanner={actionInfoBanner}
            actionError={actionError}
            onDecideAction={onDecideAction}
          />
        ) : (
          <QACopilotPanel
            caseId={caseId}
            messages={qaMessages}
            loading={qaLoading}
            onAskQuestion={onAskQuestion}
          />
        )}
      </div>
    </aside>
  );
}
