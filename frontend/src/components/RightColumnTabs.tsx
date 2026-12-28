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
    <aside className="flex flex-col overflow-hidden rounded-xl border border-[#E4E4E7] bg-white lg:h-[calc(100dvh-118px)]">
      {/* Segmented non-button tablist */}
      <div
        role="tablist"
        aria-label="Investigation actions and AI copilot"
        className="grid grid-cols-2 border-b border-[#E4E4E7] bg-[#F4F4F5] p-1"
      >
        <div
          role="tab"
          tabIndex={0}
          aria-selected={activeTab === 'actions'}
          onClick={() => onTabChange('actions')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onTabChange('actions');
            }
          }}
          className={`fg-interactive flex cursor-pointer items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold select-none ${
            activeTab === 'actions'
              ? 'bg-white text-[#0F766E] shadow-2xs ring-1 ring-[#E4E4E7]'
              : 'text-[#52525B] hover:text-[#18181B]'
          }`}
        >
          <ShieldCheck className="h-3.5 w-3.5" />
          <span>Actions &amp; audit</span>
          {actionsBadge > 0 && (
            <span
              className={`rounded px-1.5 py-0.2 font-mono text-[10px] font-semibold ${
                pendingCount > 0
                  ? 'bg-amber-100 text-[#B45309]'
                  : 'bg-[#F4F4F5] text-[#52525B]'
              }`}
            >
              {actionsBadge}
            </span>
          )}
        </div>

        <div
          role="tab"
          tabIndex={0}
          aria-selected={activeTab === 'qa'}
          onClick={() => onTabChange('qa')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onTabChange('qa');
            }
          }}
          className={`fg-interactive flex cursor-pointer items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold select-none ${
            activeTab === 'qa'
              ? 'bg-white text-[#0F766E] shadow-2xs ring-1 ring-[#E4E4E7]'
              : 'text-[#52525B] hover:text-[#18181B]'
          }`}
        >
          <MessageSquareText className="h-3.5 w-3.5" />
          <span>Ask AI copilot</span>
          {qaMessages.length > 0 && (
            <span className="rounded bg-[#F0FDFA] px-1.5 py-0.2 font-mono text-[10px] font-semibold text-[#0F766E]">
              {qaMessages.length}
            </span>
          )}
        </div>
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
