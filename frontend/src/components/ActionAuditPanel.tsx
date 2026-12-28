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
      {/* HTTP 501 calm info banner */}
      {actionInfoBanner && (
        <div className="flex items-start gap-2 rounded-xl border border-sky-200 bg-sky-50/80 p-3 text-xs text-sky-900">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
          <p className="leading-relaxed">{actionInfoBanner}</p>
        </div>
      )}

      {actionError && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
          {actionError}
        </div>
      )}

      {/* Proposed HITL Actions */}
      <div>
        <div className="mb-2.5 flex items-center justify-between">
          <h3 className="text-xs font-bold uppercase tracking-wide text-slate-600">
            Recommended Actions
          </h3>
          {proposedActions.length > 0 && (
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
              {proposedActions.length}
            </span>
          )}
        </div>

        {proposedActions.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-6 text-center">
            <ShieldCheck className="mx-auto h-6 w-6 text-slate-300" />
            <p className="mt-2 text-xs font-semibold text-slate-700">No proposed actions yet</p>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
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
              // Critical HITL guard: never treat freeze_card or initiate_chargeback as auto-executed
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
                  className={`rounded-xl border p-3.5 transition ${
                    isPending
                      ? 'border-indigo-200 bg-white shadow-2xs'
                      : isAutoCleared || isApproved
                        ? 'border-emerald-200 bg-emerald-50/40'
                        : 'border-slate-200 bg-slate-50/60'
                  }`}
                >
                  {/* Action title + status badge */}
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h4 className="text-sm font-semibold text-slate-900">{meta.title}</h4>
                      <p className="text-[11px] text-slate-500">{meta.description}</p>
                    </div>

                    {isAutoCleared && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-100 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800">
                        <CheckCircle2 className="h-3 w-3" />
                        {assessmentScore !== null && assessmentScore <= 25
                          ? 'Auto-Cleared (Score <= 25)'
                          : 'Auto-Cleared'}
                      </span>
                    )}

                    {isApproved && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[10px] font-bold text-emerald-700">
                        <CheckCircle2 className="h-3 w-3" />
                        Approved &amp; Executed
                      </span>
                    )}

                    {isRejected && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-[10px] font-bold text-slate-600">
                        <XCircle className="h-3 w-3" />
                        Rejected
                      </span>
                    )}

                    {isPending && (
                      <span
                        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${
                          isHighImpactTool
                            ? 'border-rose-200 bg-rose-50 text-rose-700'
                            : 'border-amber-200 bg-amber-50 text-amber-800'
                        }`}
                      >
                        {isHighImpactTool ? 'Human Approval Mandatory' : 'Approval Required'}
                      </span>
                    )}
                  </div>

                  {/* Rationale */}
                  <p className="mt-2.5 text-xs leading-relaxed text-slate-700">
                    {action.rationale}
                  </p>

                  {/* Collapsible technical parameters JSON (hidden by default) */}
                  <div className="mt-2.5">
                    <button
                      type="button"
                      onClick={() => toggleParams(action.action_id)}
                      className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-indigo-600"
                    >
                      {paramsVisible ? (
                        <ChevronDown className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5" />
                      )}
                      <span>View technical parameters</span>
                    </button>

                    {paramsVisible && (
                      <pre className="mt-1.5 overflow-x-auto rounded-lg border border-slate-200 bg-slate-50 p-2.5 font-mono text-[11px] leading-relaxed text-slate-700">
                        {JSON.stringify(
                          { tool_name: action.tool_name, arguments: action.arguments },
                          null,
                          2,
                        )}
                      </pre>
                    )}
                  </div>

                  {/* HITL Controls when pending approval */}
                  {isPending && (
                    <div className="mt-3 space-y-2 border-t border-slate-100 pt-3">
                      <input
                        type="text"
                        value={notesByAction[action.action_id] || ''}
                        onChange={(e) =>
                          setNotesByAction((prev) => ({
                            ...prev,
                            [action.action_id]: e.target.value,
                          }))
                        }
                        placeholder="Optional analyst note for audit trail…"
                        aria-label="Optional analyst note"
                        className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-indigo-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-100"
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
                          className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white shadow-2xs transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          {isBusy ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Check className="h-3.5 w-3.5" />
                          )}
                          <span>Approve &amp; Execute</span>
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
                          className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 disabled:cursor-not-allowed disabled:opacity-60"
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
      <div className="border-t border-slate-100 pt-4">
        <div className="mb-2.5 flex items-center justify-between">
          <h3 className="text-xs font-bold uppercase tracking-wide text-slate-600">
            Audit Trail (IST)
          </h3>
          {auditLog.length > 0 && (
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
              {auditLog.length}
            </span>
          )}
        </div>

        {auditLog.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 px-4 py-5 text-center text-xs text-slate-500">
            Decisions and auditor case briefs will be logged here with IST timestamps.
          </div>
        ) : (
          <ol className="space-y-2.5">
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
                <li
                  key={entry.entry_id}
                  className="rounded-xl border border-slate-200 bg-slate-50/50 p-3 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="font-semibold text-slate-900">{toolMeta.title}</span>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${
                        isPositive
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                          : isReject
                            ? 'border-rose-200 bg-rose-50 text-rose-700'
                            : 'border-slate-200 bg-white text-slate-600'
                      }`}
                    >
                      {entry.decision.replace(/_/g, ' ')}
                    </span>
                  </div>

                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3 w-3" />
                      {formatISTTimestamp(entry.timestamp_ist)}
                    </span>
                    <span>&middot;</span>
                    <span>Actor: {entry.actor}</span>
                  </div>

                  {analystNote && (
                    <p className="mt-1.5 rounded-md bg-white px-2.5 py-1.5 text-[11px] text-slate-700">
                      <strong className="font-semibold">Analyst note:</strong> {analystNote}
                    </p>
                  )}

                  {entry.case_brief && (
                    <div className="mt-2.5 rounded-lg border border-indigo-100 bg-white p-3">
                      <div className="mb-1.5 flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-700">
                          <FileCheck2 className="h-3.5 w-3.5" />
                          Auditor Case Brief
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopyBrief(entry.entry_id, entry.case_brief!)}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-100"
                        >
                          {copiedEntryId === entry.entry_id ? (
                            <>
                              <ClipboardCheck className="h-3 w-3 text-emerald-600" />
                              <span className="text-emerald-700">Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" />
                              <span>Copy</span>
                            </>
                          )}
                        </button>
                      </div>
                      <p className="whitespace-pre-wrap text-xs leading-relaxed text-slate-700">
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
