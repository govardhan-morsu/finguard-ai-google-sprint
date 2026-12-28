import {
  AlertTriangle,
  Building2,
  CalendarClock,
  CheckCircle2,
  Info,
  Loader2,
  Quote,
  RotateCcw,
  Sparkles,
  Store,
  User,
} from 'lucide-react';
import type { CaseDetail } from '../types';
import {
  formatChannelLabel,
  formatINR,
  formatISTTimestamp,
  getChannelBadgeClasses,
  hasAmountDiscrepancy,
} from '../utils/format';

interface CaseHeaderCardProps {
  caseDetail: CaseDetail;
  triageLoading: boolean;
  triageStepIndex: number;
  triageInfoBanner: string | null;
  triageError: string | null;
  onRunTriage: () => void;
}

const TRIAGE_PROGRESS_STEPS = [
  'Pre-triage routing with Gemini 4 Hydrogen…',
  'Cross-verifying evidence & ledger history with Gemini Helium…',
  'Scoring risk & proposing HITL actions with Gemini 4 Neon…',
];

export function CaseHeaderCard({
  caseDetail,
  triageLoading,
  triageStepIndex,
  triageInfoBanner,
  triageError,
  onRunTriage,
}: CaseHeaderCardProps) {
  const discrepancy = hasAmountDiscrepancy(caseDetail.amount_inr, caseDetail.claimed_amount_inr);
  const diffAmount = caseDetail.claimed_amount_inr - caseDetail.amount_inr;
  const ratio =
    caseDetail.amount_inr > 0 ? caseDetail.claimed_amount_inr / caseDetail.amount_inr : null;
  const isTriaged = Boolean(caseDetail.latest_triage);
  const isSme = caseDetail.segment.toLowerCase() === 'sme';

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
      {/* Subtle 3-step analyst orientation strip when untriaged */}
      {!isTriaged && (
        <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl border border-indigo-100 bg-indigo-50/60 px-3.5 py-2 text-xs text-indigo-900">
          <span className="font-semibold text-indigo-700">Analyst Workflow:</span>
          <span className="inline-flex items-center gap-1">
            <span className="flex h-4 w-4 items-center justify-center rounded-full bg-indigo-600 text-[10px] font-bold text-white">
              1
            </span>
            Review claim &amp; evidence
          </span>
          <span className="text-indigo-300">&rarr;</span>
          <span className="inline-flex items-center gap-1">
            <span className="flex h-4 w-4 items-center justify-center rounded-full bg-indigo-600 text-[10px] font-bold text-white">
              2
            </span>
            Run Gemini AI Triage
          </span>
          <span className="text-indigo-300">&rarr;</span>
          <span className="inline-flex items-center gap-1">
            <span className="flex h-4 w-4 items-center justify-center rounded-full bg-indigo-600 text-[10px] font-bold text-white">
              3
            </span>
            Approve or reject recommended action
          </span>
        </div>
      )}

      {/* Top metadata badges */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-md bg-indigo-50 px-2 py-0.5 font-mono text-xs font-bold text-indigo-700">
          {caseDetail.case_id}
        </span>
        <span
          className={`rounded-md border px-2 py-0.5 text-xs font-semibold ${getChannelBadgeClasses(
            caseDetail.channel,
          )}`}
        >
          {formatChannelLabel(caseDetail.channel)}
        </span>
        <span
          className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-semibold ${
            isSme ? 'bg-sky-50 text-sky-700' : 'bg-slate-100 text-slate-700'
          }`}
        >
          {isSme ? <Building2 className="h-3.5 w-3.5" /> : <User className="h-3.5 w-3.5" />}
          {caseDetail.segment}
        </span>
        <span className="inline-flex items-center gap-1 text-xs text-slate-500">
          <CalendarClock className="h-3.5 w-3.5 text-slate-400" />
          {formatISTTimestamp(caseDetail.timestamp_ist)}
        </span>
      </div>

      {/* Full-width Case Title for crisp readability at 1280px+ */}
      <h2 className="mt-2 text-lg leading-snug font-bold tracking-tight text-slate-900">
        {caseDetail.title}
      </h2>

      {/* Account & Merchant details paired cleanly with Primary Triage CTA */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-600">
          <span>
            <span className="text-slate-400">Account Holder:</span>{' '}
            <strong className="font-semibold text-slate-800">{caseDetail.account_holder}</strong>{' '}
            <span className="font-mono text-[11px] text-slate-500">
              ({caseDetail.account_id})
            </span>
          </span>
          <span className="inline-flex items-center gap-1">
            <Store className="h-3.5 w-3.5 text-slate-400" />
            <span className="text-slate-400">Merchant:</span>{' '}
            <strong className="font-semibold text-slate-800">{caseDetail.merchant_name}</strong>
          </span>
        </div>

        <button
          type="button"
          disabled={triageLoading}
          onClick={onRunTriage}
          className="inline-flex w-full shrink-0 cursor-pointer items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm shadow-indigo-200 transition hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-70 sm:w-auto"
        >
          {triageLoading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Analyzing Case…</span>
            </>
          ) : isTriaged ? (
            <>
              <RotateCcw className="h-4 w-4" />
              <span>Re-run Gemini Triage</span>
            </>
          ) : (
            <>
              <Sparkles className="h-4 w-4" />
              <span>Run Gemini AI Triage</span>
            </>
          )}
        </button>
      </div>

      {/* Multi-step triage loading progress bar */}
      {triageLoading && (
        <div className="mt-4 rounded-xl border border-indigo-200 bg-indigo-50/70 p-3.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-indigo-900">
            <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
            <span>
              {TRIAGE_PROGRESS_STEPS[Math.min(triageStepIndex, TRIAGE_PROGRESS_STEPS.length - 1)]}
            </span>
          </div>
          <div className="mt-2.5 grid grid-cols-3 gap-2">
            {['1. Hydrogen Pre-Triage', '2. Helium Verification', '3. Neon Actions'].map(
              (label, idx) => {
                const done = idx < triageStepIndex;
                const current = idx === triageStepIndex;
                return (
                  <div
                    key={label}
                    className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition ${
                      done
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                        : current
                          ? 'border-indigo-300 bg-white text-indigo-700 shadow-2xs'
                          : 'border-indigo-100 bg-indigo-50/40 text-indigo-400'
                    }`}
                  >
                    {label}
                  </div>
                );
              },
            )}
          </div>
        </div>
      )}

      {/* Calm Phase 1 / HTTP 501 informational banner */}
      {triageInfoBanner && !triageLoading && (
        <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-sky-200 bg-sky-50/80 px-3.5 py-3 text-xs text-sky-900">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
          <div>
            <p className="font-semibold text-sky-950">AI Triage Engine Pending Phase 2 Activation</p>
            <p className="mt-0.5 leading-relaxed text-sky-800">{triageInfoBanner}</p>
          </div>
        </div>
      )}

      {/* Unexpected error banner */}
      {triageError && !triageLoading && (
        <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-xs text-rose-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          <div>
            <p className="font-semibold">Unable to complete triage</p>
            <p className="mt-0.5 text-rose-800">{triageError}</p>
          </div>
        </div>
      )}

      {/* Bank Ledger vs Customer Claimed Amount highlight boxes */}
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Bank Ledger Amount</span>
            {caseDetail.primary_txn_id && (
              <span className="font-mono text-[11px] text-slate-500">
                {caseDetail.primary_txn_id}
              </span>
            )}
          </div>
          <p className="mt-1 text-2xl font-bold tabular-nums text-slate-900">
            {formatINR(caseDetail.amount_inr)}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            Verified posted debit in core banking ledger
          </p>
        </div>

        <div
          className={`rounded-xl border p-3.5 ${
            discrepancy
              ? 'border-rose-300 bg-rose-50/70'
              : 'border-slate-200 bg-slate-50/70'
          }`}
        >
          <div className="flex items-center justify-between text-xs font-medium">
            <span className={discrepancy ? 'font-semibold text-rose-800' : 'text-slate-500'}>
              Customer Claimed Amount
            </span>
            {discrepancy ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                <AlertTriangle className="h-3 w-3" />
                Mismatch
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                <CheckCircle2 className="h-3 w-3" />
                Matches Ledger
              </span>
            )}
          </div>
          <p
            className={`mt-1 text-2xl font-bold tabular-nums ${
              discrepancy ? 'text-rose-700' : 'text-slate-900'
            }`}
          >
            {formatINR(caseDetail.claimed_amount_inr)}
          </p>
          {discrepancy ? (
            <p className="mt-1 text-[11px] font-semibold text-rose-700">
              Difference of {diffAmount >= 0 ? '+' : ''}
              {formatINR(diffAmount)}
              {ratio !== null && ratio >= 1.5 ? ` (${ratio.toFixed(1).replace(/\.0$/, '')}× ledger)` : ''}
            </p>
          ) : (
            <p className="mt-1 text-[11px] text-slate-500">
              Claim amount matches the core banking record
            </p>
          )}
        </div>
      </div>

      {/* Customer Claim plain-English quote */}
      <div className="mt-4 rounded-xl border border-slate-200/80 border-l-4 border-l-indigo-500 bg-slate-50/60 p-3.5">
        <div className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
          <Quote className="h-3.5 w-3.5 text-indigo-500" />
          <span>Customer Claim / Alert Summary</span>
        </div>
        <p className="text-sm leading-relaxed text-slate-800">{caseDetail.customer_claim}</p>
      </div>
    </section>
  );
}
