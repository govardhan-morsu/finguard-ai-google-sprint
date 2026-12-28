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
  const radius = 56;
  const cx = 72;
  const cy = 66;
  const arcLength = Math.PI * radius;
  const dashOffset = arcLength * (1 - clamped / 100);

  return (
    <div className="relative flex flex-col items-center">
      <svg
        width="144"
        height="84"
        viewBox="0 0 144 84"
        className="overflow-visible"
        aria-label={`Risk score ${clamped} out of 100`}
      >
        <path
          d={`M ${cx - radius} ${cy} A ${radius} ${radius} 0 0 1 ${cx + radius} ${cy}`}
          fill="none"
          stroke="#E4E4E7"
          strokeWidth="11"
          strokeLinecap="round"
        />
        <path
          d={`M ${cx - radius} ${cy} A ${radius} ${radius} 0 0 1 ${cx + radius} ${cy}`}
          fill="none"
          stroke={accentColor}
          strokeWidth="11"
          strokeLinecap="round"
          strokeDasharray={arcLength}
          strokeDashoffset={dashOffset}
          style={{ transition: 'stroke-dashoffset 450ms cubic-bezier(0.22, 1, 0.36, 1)' }}
        />
        <text
          x={cx}
          y={cy - 12}
          textAnchor="middle"
          className="fill-[#18181B] font-mono text-3xl font-bold"
        >
          {clamped}
        </text>
        <text
          x={cx}
          y={cy + 6}
          textAnchor="middle"
          className="fill-[#71717A] font-mono text-[11px] font-medium"
        >
          Score / 100
        </text>
      </svg>
      <div className="mt-0.5 flex w-36 justify-between font-mono text-[10px] text-[#71717A]">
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
    Object.values(latency_ms || {}).reduce(
      (acc, val) => acc + (typeof val === 'number' ? val : 0),
      0,
    );

  return (
    <section className="space-y-4 rounded-xl border border-[#E4E4E7] bg-white p-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E4E4E7] pb-3">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-[#0F766E]" />
          <h3 className="text-sm font-semibold text-[#18181B]">Explainable risk assessment</h3>
          {triage.mock_mode && (
            <span className="rounded border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-[#B45309]">
              Simulated (Mock mode)
            </span>
          )}
        </div>
        <div className="inline-flex items-center gap-1.5 font-mono text-xs text-[#52525B]">
          <Clock className="h-3.5 w-3.5 text-[#71717A]" />
          <span>Latency: {formatLatency(totalLatency)}</span>
        </div>
      </div>

      {/* Gauge + Verdict Summary */}
      <div
        className={`flex flex-col gap-5 rounded-lg border p-4 sm:flex-row sm:items-center ${riskMeta.bgSoftClass}`}
      >
        <div className="shrink-0">
          <RiskScoreGauge score={assessment.score} accentColor={riskMeta.accentColor} />
        </div>

        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-xs font-semibold ${riskMeta.badgeClass}`}
            >
              {assessment.band === 'LOW' ? (
                <CheckCircle2 className="h-3.5 w-3.5" />
              ) : (
                <ShieldAlert className="h-3.5 w-3.5" />
              )}
              {riskMeta.label}
            </span>
            <span className="rounded border border-[#E4E4E7] bg-white px-2 py-0.5 font-mono text-xs font-medium text-[#18181B]">
              Confidence {confidencePct}%
            </span>
            <span className="rounded border border-[#99F6E4] bg-[#F0FDFA] px-2 py-0.5 text-xs font-semibold text-[#0F766E]">
              Recommended: {recommendedMeta.shortLabel}
            </span>
          </div>

          <p className="text-sm font-semibold text-[#18181B]">{riskMeta.verdict}</p>
          <p className="max-w-[70ch] text-sm leading-relaxed text-[#52525B]">{assessment.summary}</p>

          {pretriage?.one_line_summary && (
            <p className="text-xs text-[#52525B]">
              <strong className="font-semibold text-[#18181B]">Pre-triage signal:</strong>{' '}
              {pretriage.one_line_summary}
            </p>
          )}
        </div>
      </div>

      {/* Multi-model execution trace */}
      <div className="rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] p-3.5">
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#18181B]">
            <Cpu className="h-3.5 w-3.5 text-[#0F766E]" />
            Multi-model execution trace
          </span>
          {fallbackTriggered && (
            <span className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-[#B45309]">
              <AlertTriangle className="h-3 w-3" />
              Neon to Helium fallback active
            </span>
          )}
          {!fallbackTriggered && models_used?.escalated_to_orchestrator === true && (
            <span className="inline-flex items-center gap-1 rounded border border-[#99F6E4] bg-[#F0FDFA] px-2 py-0.5 text-[11px] font-semibold text-[#0F766E]">
              Escalated to Neon orchestrator
            </span>
          )}
          {!fallbackTriggered && models_used?.escalated_to_orchestrator === false && (
            <span className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-[#15803D]">
              Resolved on Helium (no escalation)
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 divide-y divide-[#E4E4E7] overflow-hidden rounded-lg border border-[#E4E4E7] bg-white sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          {[
            {
              stage: '1. Pre-triage',
              model: models_used?.pretriage,
              ms: latency_ms?.pretriage,
              warn: false,
            },
            {
              stage: '2. Evidence & scoring',
              model: models_used?.assessment,
              ms: latency_ms?.assessment,
              warn: false,
            },
            {
              stage: '3. Action orchestration',
              model: models_used?.actions,
              ms: latency_ms?.actions,
              warn: fallbackTriggered,
            },
          ].map((step) => (
            <div
              key={step.stage}
              className={`px-3 py-2 text-xs ${step.warn ? 'bg-amber-50/60' : 'bg-white'}`}
            >
              <p className="text-[11px] text-[#52525B]">{step.stage}</p>
              <div className="mt-0.5 flex items-center justify-between gap-2">
                <span title={step.model || ''} className="truncate font-mono font-semibold text-[#18181B]">
                  {formatModelShortName(step.model)}
                </span>
                <span className="shrink-0 font-mono text-[11px] text-[#71717A]">
                  {formatLatency(step.ms)}
                </span>
              </div>
            </div>
          ))}
        </div>

        {fallbackTriggered && fallbackReason && (
          <p className="mt-2 text-[11px] text-[#B45309]">
            <strong>Fallback note:</strong> {fallbackReason}
          </p>
        )}
      </div>

      {/* Multimodal Evidence Findings */}
      {assessment.evidence_findings.length > 0 && (
        <div>
          <div className="mb-2 flex items-center gap-1.5">
            <FileSearch className="h-4 w-4 text-[#0F766E]" />
            <h4 className="text-xs font-semibold text-[#18181B]">
              Evidence cross-verification ({assessment.evidence_findings.length})
            </h4>
          </div>
          <div className="space-y-2.5">
            {assessment.evidence_findings.map((finding, idx) => {
              const statusMeta = getEvidenceStatusMeta(finding.status);
              return (
                <div
                  key={`${finding.file}-${idx}`}
                  className={`rounded-lg border p-3.5 ${statusMeta.cardBorderClass}`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-[#18181B]">
                      {finding.file}
                    </span>
                    <span
                      className={`inline-flex items-center rounded border px-2 py-0.5 text-[11px] font-semibold ${statusMeta.badgeClass}`}
                    >
                      {statusMeta.label}
                    </span>
                  </div>

                  <p className="mt-1.5 text-xs leading-relaxed text-[#52525B]">{finding.detail}</p>

                  {(finding.ledger_value || finding.evidence_value) && (
                    <div className="mt-2.5 grid grid-cols-1 divide-y divide-[#E4E4E7] overflow-hidden rounded-md border border-[#E4E4E7] bg-white sm:grid-cols-2 sm:divide-x sm:divide-y-0">
                      <div className="px-3 py-2">
                        <p className="text-[11px] text-[#71717A]">Bank ledger value</p>
                        <p className="mt-0.5 font-mono text-xs font-semibold text-[#18181B]">
                          {finding.ledger_value || 'N/A'}
                        </p>
                      </div>
                      <div className="px-3 py-2">
                        <p className="text-[11px] text-[#71717A]">Observed in evidence</p>
                        <p className="mt-0.5 font-mono text-xs font-semibold text-[#18181B]">
                          {finding.evidence_value || 'N/A'}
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
          <div className="mb-2 flex items-center gap-1.5">
            <Scale className="h-4 w-4 text-[#0F766E]" />
            <h4 className="text-xs font-semibold text-[#18181B]">
              Policy rules &amp; risk signals ({assessment.signals.length})
            </h4>
          </div>
          <div className="divide-y divide-[#E4E4E7] rounded-lg border border-[#E4E4E7]">
            {assessment.signals.map((sig, idx) => {
              const isReducing = sig.score_impact < 0;
              return (
                <div
                  key={`${sig.rule_id}-${idx}`}
                  className="flex items-start justify-between gap-3 bg-white p-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded bg-[#F4F4F5] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[#18181B]">
                        {sig.rule_id}
                      </span>
                      <span className="text-xs font-semibold text-[#18181B]">{sig.title}</span>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-[#52525B]">{sig.detail}</p>
                  </div>
                  <span
                    className={`shrink-0 rounded border px-2 py-0.5 font-mono text-xs font-semibold ${
                      isReducing
                        ? 'border-emerald-200 bg-emerald-50 text-[#15803D]'
                        : 'border-rose-200 bg-rose-50 text-[#BE123C]'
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
        <div className="rounded-lg border border-[#E4E4E7] bg-[#FAFAFA]">
          <button
            type="button"
            onClick={() => setTraceOpen((prev) => !prev)}
            className="fg-interactive flex w-full cursor-pointer items-center justify-between px-3.5 py-2.5 text-left text-xs font-semibold text-[#18181B] hover:bg-[#F4F4F5]"
          >
            <span className="inline-flex items-center gap-1.5">
              <ListChecks className="h-4 w-4 text-[#0F766E]" />
              Step-by-step reasoning trace ({assessment.reasoning_trace.length} steps)
            </span>
            {traceOpen ? (
              <ChevronDown className="h-4 w-4 text-[#71717A]" />
            ) : (
              <ChevronRight className="h-4 w-4 text-[#71717A]" />
            )}
          </button>

          {traceOpen && (
            <ol className="space-y-2 border-t border-[#E4E4E7] bg-white px-4 py-3 text-xs text-[#52525B]">
              {assessment.reasoning_trace.map((step, index) => (
                <li key={index} className="flex gap-2.5 leading-relaxed">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded bg-[#F0FDFA] font-mono text-[10px] font-semibold text-[#0F766E]">
                    {index + 1}
                  </span>
                  <span className="text-[#18181B]">{step}</span>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </section>
  );
}
