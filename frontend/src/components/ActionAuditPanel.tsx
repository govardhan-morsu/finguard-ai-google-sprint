import { useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  Clock,
  Copy,
  FileCheck2,
  Info,
  Loader2,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type { ApprovalDecision, AuditEntry, ProposedAction } from '../types';
import { formatISTTimestamp, getToolDisplayMeta } from '../utils/format';

interface ActionAuditPanelProps {
  proposedActions: ProposedAction[];
  auditLog: AuditEntry[];
  assessmentScore: number | null;
  actionLoadingId: string | null;
  actionInfoBanner: string | null;
  actionError: string | null;
  onDecideAction: (actionId: string, decision: ApprovalDecision, analystNote?: string) => void;
}

export function ActionAuditPanel({
  proposedActions,
  auditLog,
  assessmentScore,
  actionLoadingId,
  actionInfoBanner,
  actionError,
  onDecideAction,
}: ActionAuditPanelProps) {
  const [notesByAction, setNotesByAction] = useState<Record<string, string>>({});
  const [expandedParams, setExpandedParams] = useState<Record<string, boolean>>({});
  const [copiedEntryId, setCopiedEntryId] = useState<string | null>(null);

  const toggleParams = (actionId: string) => {
    setExpandedParams((prev) => ({ ...prev, [actionId]: !prev[actionId] }));
  };

  const handleCopyBrief = async (entryId: string, brief: string) => {
    try {
      await navigator.clipboard.writeText(brief);
      setCopiedEntryId(entryId);
      setTimeout(() => {
        setCopiedEntryId((current) => (current === entryId ? null : current));
      }, 2000);
    } catch {
      // Clipboard API unavailable
    }
  };

  return (
    <div className="space-y-5">
      {actionInfoBanner && (
        <div className="flex items-start gap-2 rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] p-3 text-xs text-[#18181B]">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#0F766E]" />
          <p className="leading-relaxed text-[#52525B]">{actionInfoBanner}</p>
        </div>
      )}

      {actionError && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-[#BE123C]">
          {actionError}
        </div>
      )}

      {/* Proposed HITL Actions */}
      <div>
        <div className="mb-2.5 flex items-center justify-between">
          <h3 className="text-xs font-semibold text-[#18181B]">Recommended actions</h3>
          {proposedActions.length > 0 && (
            <span className="rounded bg-[#F4F4F5] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#52525B]">
              {proposedActions.length}
            </span>
          )}
        </div>

        {proposedActions.length === 0 ? (
          <div className="rounded-lg border border-dashed border-[#E4E4E7] bg-[#FAFAFA] px-4 py-6 text-center">
            <ShieldCheck className="mx-auto h-6 w-6 text-[#A1A1AA]" />
            <p className="mt-2 text-xs font-semibold text-[#18181B]">No proposed actions yet</p>
            <p className="mt-1 text-xs leading-relaxed text-[#52525B]">
              Run Gemini AI Triage on this case to generate policy-backed recommendations with
              human-in-the-loop approval controls.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {proposedActions.map((action) => {
              const meta = getToolDisplayMeta(action.tool_name);
              const isHighImpactTool =
                action.tool_name === 'freeze_card' || action.tool_name === 'initiate_chargeback';
              const isPending =
                action.status === 'pending_approval' ||
                (isHighImpactTool && action.status === 'auto_executed');
              const isAutoCleared = !isHighImpactTool && action.status === 'auto_executed';
              const isApproved = action.status === 'approved';
              const isRejected = action.status === 'rejected';
              const isBusy = actionLoadingId === action.action_id;
              const paramsVisible = Boolean(expandedParams[action.action_id]);

              return (
                <div
                  key={action.action_id}
                  className={`rounded-lg border p-3.5 ${
                    isPending
                      ? 'border-[#0F766E]/40 bg-white'
                      : isAutoCleared || isApproved
                        ? 'border-emerald-200 bg-emerald-50/35'
                        : 'border-[#E4E4E7] bg-[#FAFAFA]'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h4 className="text-xs font-semibold text-[#18181B]">{meta.title}</h4>
                      <p className="mt-0.5 text-[11px] text-[#52525B]">{meta.description}</p>
                    </div>

                    {isAutoCleared && (
                      <span className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-[#15803D]">
                        <CheckCircle2 className="h-3 w-3" />
                        {assessmentScore !== null && assessmentScore <= 25
                          ? 'Auto-cleared (<= 25)'
                          : 'Auto-cleared'}
                      </span>
                    )}

                    {isApproved && (
                      <span className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-[#15803D]">
                        <CheckCircle2 className="h-3 w-3" />
                        Approved &amp; executed
                      </span>
                    )}

                    {isRejected && (
                      <span className="inline-flex items-center gap-1 rounded border border-[#E4E4E7] bg-[#F4F4F5] px-2 py-0.5 text-[10px] font-semibold text-[#52525B]">
                        <XCircle className="h-3 w-3" />
                        Rejected
                      </span>
                    )}

                    {isPending && (
                      <span
                        className={`inline-flex items-center rounded border px-2 py-0.5 text-[10px] font-semibold ${
                          isHighImpactTool
                            ? 'border-rose-200 bg-rose-50 text-[#BE123C]'
                            : 'border-amber-200 bg-amber-50 text-[#B45309]'
                        }`}
                      >
                        {isHighImpactTool ? 'Human approval mandatory' : 'Approval required'}
                      </span>
                    )}
                  </div>

                  <p className="mt-2.5 text-xs leading-relaxed text-[#52525B]">
                    {action.rationale}
                  </p>

                  <div className="mt-2.5">
                    <button
                      type="button"
                      onClick={() => toggleParams(action.action_id)}
                      className="fg-interactive inline-flex cursor-pointer items-center gap-1 text-[11px] font-medium text-[#52525B] hover:text-[#0F766E]"
                    >
                      {paramsVisible ? (
                        <ChevronDown className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5" />
                      )}
                      <span>View technical parameters</span>
                    </button>

                    {paramsVisible && (
                      <pre className="mt-1.5 overflow-x-auto rounded-md border border-[#E4E4E7] bg-[#FAFAFA] p-2.5 font-mono text-[11px] leading-relaxed text-[#18181B]">
                        {JSON.stringify(
                          { tool_name: action.tool_name, arguments: action.arguments },
                          null,
                          2,
                        )}
                      </pre>
                    )}
                  </div>

                  {isPending && (
                    <div className="mt-3 space-y-2 border-t border-[#E4E4E7] pt-3">
                      <input
                        type="text"
                        value={notesByAction[action.action_id] || ''}
                        onChange={(e) =>
                          setNotesByAction((prev) => ({
                            ...prev,
                            [action.action_id]: e.target.value,
                          }))
                        }
                        placeholder="Optional analyst note for audit trail..."
                        aria-label="Optional analyst note"
                        className="fg-interactive w-full rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] px-2.5 py-1.5 text-xs text-[#18181B] placeholder:text-[#71717A] focus:border-[#0F766E] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20"
                      />

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            onDecideAction(
                              action.action_id,
                              'approve',
                              notesByAction[action.action_id]?.trim() || undefined,
                            )
                          }
                          className="fg-interactive fg-btn-press inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-[#0F766E] px-3 py-2 text-xs font-semibold text-white hover:bg-[#115E59] disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          {isBusy ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Check className="h-3.5 w-3.5" />
                          )}
                          <span>Approve &amp; execute</span>
                        </button>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            onDecideAction(
                              action.action_id,
                              'reject',
                              notesByAction[action.action_id]?.trim() || undefined,
                            )
                          }
                          className="fg-interactive fg-btn-press inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[#E4E4E7] bg-white px-3 py-2 text-xs font-semibold text-[#18181B] hover:border-rose-300 hover:bg-rose-50 hover:text-[#BE123C] disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          <span>Reject</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Audit Trail */}
      <div className="border-t border-[#E4E4E7] pt-4">
        <div className="mb-2.5 flex items-center justify-between">
          <h3 className="text-xs font-semibold text-[#18181B]">Audit trail (IST)</h3>
          {auditLog.length > 0 && (
            <span className="rounded bg-[#F4F4F5] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#52525B]">
              {auditLog.length}
            </span>
          )}
        </div>

        {auditLog.length === 0 ? (
          <div className="rounded-lg border border-dashed border-[#E4E4E7] bg-[#FAFAFA] px-4 py-5 text-center text-xs text-[#52525B]">
            Decisions and auditor case briefs are logged here with IST timestamps.
          </div>
        ) : (
          <ol className="divide-y divide-[#E4E4E7] rounded-lg border border-[#E4E4E7] bg-white">
            {auditLog.map((entry) => {
              const toolMeta = getToolDisplayMeta(entry.action);
              const decisionLower = entry.decision.toLowerCase();
              const isPositive =
                decisionLower.includes('approve') || decisionLower.includes('auto');
              const isReject = decisionLower.includes('reject');
              const analystNote =
                typeof entry.details?.analyst_note === 'string'
                  ? entry.details.analyst_note
                  : null;

              return (
                <li key={entry.entry_id} className="p-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="font-semibold text-[#18181B]">{toolMeta.title}</span>
                    <span
                      className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                        isPositive
                          ? 'border-emerald-200 bg-emerald-50 text-[#15803D]'
                          : isReject
                            ? 'border-rose-200 bg-rose-50 text-[#BE123C]'
                            : 'border-[#E4E4E7] bg-[#FAFAFA] text-[#52525B]'
                      }`}
                    >
                      {entry.decision.replace(/_/g, ' ')}
                    </span>
                  </div>

                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#52525B]">
                    <span className="inline-flex items-center gap-1 font-mono">
                      <Clock className="h-3 w-3 text-[#71717A]" />
                      {formatISTTimestamp(entry.timestamp_ist)}
                    </span>
                    <span>·</span>
                    <span>Actor: {entry.actor}</span>
                  </div>

                  {analystNote && (
                    <p className="mt-1.5 rounded bg-[#FAFAFA] px-2.5 py-1.5 text-[11px] text-[#18181B]">
                      <strong className="font-semibold">Analyst note:</strong> {analystNote}
                    </p>
                  )}

                  {entry.case_brief && (
                    <div className="mt-2.5 rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] p-3">
                      <div className="mb-1.5 flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0F766E]">
                          <FileCheck2 className="h-3.5 w-3.5" />
                          Auditor case brief
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleCopyBrief(entry.entry_id, entry.case_brief!)}
                          className="fg-interactive inline-flex cursor-pointer items-center gap-1 rounded border border-[#E4E4E7] bg-white px-2 py-0.5 text-[11px] font-medium text-[#52525B] hover:bg-[#F4F4F5] hover:text-[#18181B]"
                        >
                          {copiedEntryId === entry.entry_id ? (
                            <>
                              <ClipboardCheck className="h-3 w-3 text-[#15803D]" />
                              <span className="text-[#15803D]">Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" />
                              <span>Copy</span>
                            </>
                          )}
                        </button>
                      </div>
                      <p className="whitespace-pre-wrap text-xs leading-relaxed text-[#18181B]">
                        {entry.case_brief}
                      </p>
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </div>
  );
}
