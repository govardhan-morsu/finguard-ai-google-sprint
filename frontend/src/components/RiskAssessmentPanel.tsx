import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Cpu,
  FileSearch,
  ListChecks,
  Scale,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import type { TriageResponse } from '../types';
import {
  formatLatency,
  formatModelShortName,
  getEvidenceStatusMeta,
  getRiskBandMeta,
  getToolDisplayMeta,
} from '../utils/format';

interface RiskAssessmentPanelProps {
  triage: TriageResponse;
}

function RiskScoreGauge({ score, accentColor }: { score: number; accentColor: string }) {
  const clamped = Math.max(0, Math.min(100, score));
  const radius = 58;
  const cx = 74;
  const cy = 68;
  const arcLength = Math.PI * radius; // semi-circle circumference
  const dashOffset = arcLength * (1 - clamped / 100);

  return (
    <div className="relative flex flex-col items-center">
      <svg
        width="148"
        height="88"
        viewBox="0 0 148 88"
        className="overflow-visible"
        aria-label={`Risk score ${clamped} out of 100`}
      >
        {/* Background semi-circle track */}
        <path
          d={`M ${cx - radius} ${cy} A ${radius} ${radius} 0 0 1 ${cx + radius} ${cy}`}
          fill="none"
          stroke="#e2e8f0"
          strokeWidth="12"
          strokeLinecap="round"
        />
        {/* Active score arc */}
        <path
          d={`M ${cx - radius} ${cy} A ${radius} ${radius} 0 0 1 ${cx + radius} ${cy}`}
          fill="none"
          stroke={accentColor}
          strokeWidth="12"
          strokeLinecap="round"
          strokeDasharray={arcLength}
          strokeDashoffset={dashOffset}
          style={{ transition: 'stroke-dashoffset 600ms ease-out' }}
        />
        <text
          x={cx}
          y={cy - 12}
          textAnchor="middle"
          className="fill-slate-900 text-3xl font-bold tabular-nums"
        >
          {clamped}
        </text>
        <text
          x={cx}
          y={cy + 6}
          textAnchor="middle"
          className="fill-slate-400 text-[11px] font-semibold uppercase tracking-wider"
        >
          Risk / 100
        </text>
      </svg>
      <div className="mt-0.5 flex w-36 justify-between text-[10px] font-medium text-slate-400">
        <span>0 Safe</span>
        <span>100 Fraud</span>
      </div>
    </div>
  );
}

export function RiskAssessmentPanel({ triage }: RiskAssessmentPanelProps) {
  const [traceOpen, setTraceOpen] = useState(false);

  const { assessment, pretriage, models_used, latency_ms } = triage;
  const riskMeta = getRiskBandMeta(assessment.band);
  const recommendedMeta = getToolDisplayMeta(assessment.recommended_action);
  const confidencePct = Math.round(assessment.confidence * 100);
  const fallbackTriggered = Boolean(models_used?.fallback_triggered);
  const fallbackReason =
    typeof models_used?.fallback_reason === 'string' ? models_used.fallback_reason : null;

  const totalLatency =
    latency_ms?.total ??
    Object.values(latency_ms || {}).reduce((acc, val) => acc + (typeof val === 'number' ? val : 0), 0);

  return (
    <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
      {/* Header + Executive Verdict */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-indigo-600" />
          <h3 className="text-sm font-semibold text-slate-900">Explainable Risk Assessment</h3>
          {triage.mock_mode && (
            <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
              Simulated (Mock Mode)
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-500">
          <Clock className="h-3.5 w-3.5 text-slate-400" />
          <span>Total latency: {formatLatency(totalLatency)}</span>
        </div>
      </div>

      {/* Gauge + Verdict Summary */}
      <div className={`flex flex-col gap-5 rounded-xl border p-4 sm:flex-row sm:items-center ${riskMeta.bgSoftClass}`}>
        <div className="shrink-0">
          <RiskScoreGauge score={assessment.score} accentColor={riskMeta.accentColor} />
        </div>

        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-bold ${riskMeta.badgeClass}`}
            >
              {assessment.band === 'LOW' ? (
                <CheckCircle2 className="h-3.5 w-3.5" />
              ) : (
                <ShieldAlert className="h-3.5 w-3.5" />
              )}
              {riskMeta.label}
            </span>
            <span className="rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-xs font-semibold text-slate-700">
              Confidence: {confidencePct}%
            </span>
            <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
              Recommended: {recommendedMeta.shortLabel}
            </span>
          </div>

          <p className="text-sm font-semibold text-slate-900">{riskMeta.verdict}</p>
          <p className="text-sm leading-relaxed text-slate-700">{assessment.summary}</p>

          {pretriage?.one_line_summary && (
            <p className="text-xs text-slate-500">
              <strong className="font-semibold text-slate-600">Pre-triage signal:</strong>{' '}
              {pretriage.one_line_summary}
            </p>
          )}
        </div>
      </div>

      {/* Per-step AI Model & Latency Breakdown */}
      <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            <Cpu className="h-3.5 w-3.5 text-indigo-500" />
            Multi-Model Execution Trace
          </span>
          {fallbackTriggered && (
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
              <AlertTriangle className="h-3 w-3 text-amber-600" />
              Neon &rarr; Helium fallback active
            </span>
          )}
          {!fallbackTriggered && models_used?.escalated_to_orchestrator === true && (
            <span className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700">
              Escalated to Neon Orchestrator
            </span>
          )}
          {!fallbackTriggered && models_used?.escalated_to_orchestrator === false && (
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
              Resolved on Helium (no escalation)
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {[
            {
              stage: '1. Pre-Triage',
              model: models_used?.pretriage,
              ms: latency_ms?.pretriage,
              warn: false,
            },
            {
              stage: '2. Evidence & Scoring',
              model: models_used?.assessment,
              ms: latency_ms?.assessment,
              warn: false,
            },
            {
              stage: '3. Action Orchestration',
              model: models_used?.actions,
              ms: latency_ms?.actions,
              warn: fallbackTriggered,
            },
          ].map((step) => (
            <div
              key={step.stage}
              className={`rounded-lg border px-3 py-2 text-xs ${
                step.warn
                  ? 'border-amber-200 bg-amber-50/70'
                  : 'border-slate-200 bg-white'
              }`}
            >
              <p className="text-[11px] font-medium text-slate-500">{step.stage}</p>
              <div className="mt-0.5 flex items-center justify-between gap-2">
                <span
                  title={step.model || ''}
                  className="truncate font-semibold text-slate-800"
                >
                  {formatModelShortName(step.model)}
                </span>
                <span className="shrink-0 font-mono text-[11px] text-slate-500">
                  {formatLatency(step.ms)}
                </span>
              </div>
            </div>
          ))}
        </div>

        {fallbackTriggered && fallbackReason && (
          <p className="mt-2 text-[11px] text-amber-800">
            <strong>Fallback note:</strong> {fallbackReason}
          </p>
        )}
      </div>

      {/* Multimodal Evidence Findings */}
      {assessment.evidence_findings.length > 0 && (
        <div>
          <div className="mb-2.5 flex items-center gap-1.5">
            <FileSearch className="h-4 w-4 text-indigo-600" />
            <h4 className="text-xs font-bold uppercase tracking-wide text-slate-700">
              Evidence Cross-Verification ({assessment.evidence_findings.length})
            </h4>
          </div>
          <div className="space-y-2.5">
            {assessment.evidence_findings.map((finding, idx) => {
              const statusMeta = getEvidenceStatusMeta(finding.status);
              return (
                <div
                  key={`${finding.file}-${idx}`}
                  className={`rounded-xl border p-3.5 ${statusMeta.cardBorderClass}`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-slate-800">
                      {finding.file}
                    </span>
                    <span
                      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${statusMeta.badgeClass}`}
                    >
                      {statusMeta.label}
                    </span>
                  </div>

                  <p className="mt-2 text-xs leading-relaxed text-slate-700">{finding.detail}</p>

                  {(finding.ledger_value || finding.evidence_value) && (
                    <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <div className="rounded-lg border border-slate-200/80 bg-white px-3 py-2">
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                          Bank Ledger Value
                        </p>
                        <p className="mt-0.5 text-xs font-semibold text-slate-900">
                          {finding.ledger_value || '—'}
                        </p>
                      </div>
                      <div className="rounded-lg border border-slate-200/80 bg-white px-3 py-2">
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                          Observed in Evidence
                        </p>
                        <p className="mt-0.5 text-xs font-semibold text-slate-900">
                          {finding.evidence_value || '—'}
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Policy Signals */}
      {assessment.signals.length > 0 && (
        <div>
          <div className="mb-2.5 flex items-center gap-1.5">
            <Scale className="h-4 w-4 text-indigo-600" />
            <h4 className="text-xs font-bold uppercase tracking-wide text-slate-700">
              Policy Rules &amp; Risk Signals ({assessment.signals.length})
            </h4>
          </div>
          <div className="space-y-2">
            {assessment.signals.map((sig, idx) => {
              const isReducing = sig.score_impact < 0;
              return (
                <div
                  key={`${sig.rule_id}-${idx}`}
                  className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/50 p-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded bg-slate-200/80 px-1.5 py-0.5 font-mono text-[11px] font-bold text-slate-800">
                        {sig.rule_id}
                      </span>
                      <span className="text-xs font-semibold text-slate-900">{sig.title}</span>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600">{sig.detail}</p>
                  </div>
                  <span
                    className={`shrink-0 rounded-lg border px-2 py-1 font-mono text-xs font-bold tabular-nums ${
                      isReducing
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                        : 'border-rose-200 bg-rose-50 text-rose-700'
                    }`}
                  >
                    {sig.score_impact > 0 ? `+${sig.score_impact}` : sig.score_impact} pts
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Collapsible Step-by-Step Reasoning Trace */}
      {assessment.reasoning_trace.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-slate-50/60">
          <button
            type="button"
            onClick={() => setTraceOpen((prev) => !prev)}
            className="flex w-full cursor-pointer items-center justify-between px-3.5 py-2.5 text-left text-xs font-semibold text-slate-700 hover:text-slate-900"
          >
            <span className="inline-flex items-center gap-1.5">
              <ListChecks className="h-4 w-4 text-indigo-600" />
              Step-by-Step Reasoning Trace ({assessment.reasoning_trace.length} steps)
            </span>
            {traceOpen ? (
              <ChevronDown className="h-4 w-4 text-slate-400" />
            ) : (
              <ChevronRight className="h-4 w-4 text-slate-400" />
            )}
          </button>

          {traceOpen && (
            <ol className="space-y-2 border-t border-slate-200/80 px-4 py-3 text-xs text-slate-700">
              {assessment.reasoning_trace.map((step, index) => (
                <li key={index} className="flex gap-2.5 leading-relaxed">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-[10px] font-bold text-indigo-700">
                    {index + 1}
                  </span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </section>
  );
}
