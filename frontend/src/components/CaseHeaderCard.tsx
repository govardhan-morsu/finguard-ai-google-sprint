import {
  AlertTriangle,
  Building2,
  CalendarClock,
  CheckCircle2,
  Info,
  Loader2,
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
  'Stage 1: Pre-triage routing on Gemini 4 Hydrogen...',
  'Stage 2: Multimodal ledger and evidence cross-verification on Gemini Helium...',
  'Stage 3: Scoring risk and preparing HITL actions on Gemini 4 Neon...',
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
    <section className="rounded-xl border border-[#E4E4E7] bg-white p-5">
      {/* Top metadata row */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded border border-[#99F6E4] bg-[#F0FDFA] px-2 py-0.5 font-mono text-xs font-semibold text-[#0F766E]">
          {caseDetail.case_id}
        </span>
        {caseDetail.is_custom && (
          <span className="rounded border border-[#99F6E4] bg-[#F0FDFA] px-2 py-0.5 text-xs font-semibold text-[#0F766E]">
            Custom case
          </span>
        )}
        <span
          className={`rounded border px-2 py-0.5 text-xs font-medium ${getChannelBadgeClasses(
            caseDetail.channel,
          )}`}
        >
          {formatChannelLabel(caseDetail.channel)}
        </span>
        <span className="inline-flex items-center gap-1 rounded border border-[#E4E4E7] bg-[#FAFAFA] px-2 py-0.5 text-xs font-medium text-[#52525B]">
          {isSme ? <Building2 className="h-3.5 w-3.5 text-[#0F766E]" /> : <User className="h-3.5 w-3.5" />}
          {caseDetail.segment}
        </span>
        <span className="inline-flex items-center gap-1 font-mono text-xs text-[#52525B]">
          <CalendarClock className="h-3.5 w-3.5 text-[#71717A]" />
          {formatISTTimestamp(caseDetail.timestamp_ist)}
        </span>
      </div>

      {/* Case Title */}
      <h2 className="mt-2.5 text-lg leading-snug font-bold tracking-tight text-[#18181B]">
        {caseDetail.title}
      </h2>

      {/* Account & Merchant details + Primary Triage CTA */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-b border-[#E4E4E7] pb-4">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[#52525B]">
          <span>
            <span>Account holder:</span>{' '}
            <strong className="font-semibold text-[#18181B]">{caseDetail.account_holder}</strong>{' '}
            <span className="font-mono text-[11px] text-[#71717A]">({caseDetail.account_id})</span>
          </span>
          <span className="inline-flex items-center gap-1">
            <Store className="h-3.5 w-3.5 text-[#71717A]" />
            <span>Merchant:</span>{' '}
            <strong className="font-semibold text-[#18181B]">{caseDetail.merchant_name}</strong>
          </span>
        </div>

        <button
          type="button"
          disabled={triageLoading}
          onClick={onRunTriage}
          className="fg-interactive fg-btn-press inline-flex w-full shrink-0 cursor-pointer items-center justify-center gap-2 rounded-lg bg-[#0F766E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#115E59] focus:outline-none focus:ring-2 focus:ring-[#0F766E] focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-65 sm:w-auto"
        >
          {triageLoading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Analyzing case...</span>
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

      {/* Multi-step triage loading progress */}
      {triageLoading && (
        <div className="mt-4 rounded-lg border border-[#99F6E4] bg-[#F0FDFA] p-3.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#0F766E]">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>
              {TRIAGE_PROGRESS_STEPS[Math.min(triageStepIndex, TRIAGE_PROGRESS_STEPS.length - 1)]}
            </span>
          </div>
          <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-3">
            {['1. Hydrogen pre-triage', '2. Helium verification', '3. Neon actions'].map(
              (label, idx) => {
                const done = idx < triageStepIndex;
                const current = idx === triageStepIndex;
                return (
                  <div
                    key={label}
                    className={`rounded-md border px-2.5 py-1.5 text-[11px] font-medium ${
                      done
                        ? 'border-emerald-200 bg-emerald-50 text-[#15803D]'
                        : current
                          ? 'border-[#0F766E] bg-white font-semibold text-[#0F766E]'
                          : 'border-[#E4E4E7] bg-white/60 text-[#71717A]'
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

      {/* Informational HTTP 501 banner */}
      {triageInfoBanner && !triageLoading && (
        <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] px-3.5 py-3 text-xs text-[#18181B]">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#0F766E]" />
          <div>
            <p className="font-semibold">AI triage endpoint unavailable</p>
            <p className="mt-0.5 leading-relaxed text-[#52525B]">{triageInfoBanner}</p>
          </div>
        </div>
      )}

      {/* Error banner */}
      {triageError && !triageLoading && (
        <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-3 text-xs text-[#BE123C]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-semibold">Unable to complete triage</p>
            <p className="mt-0.5">{triageError}</p>
          </div>
        </div>
      )}

      {/* Bank Ledger vs Customer Claimed Amount comparison */}
      <div className="mt-4 grid grid-cols-1 divide-y divide-[#E4E4E7] overflow-hidden rounded-lg border border-[#E4E4E7] sm:grid-cols-2 sm:divide-x sm:divide-y-0">
        <div className="bg-[#FAFAFA] p-3.5">
          <div className="flex items-center justify-between text-xs font-medium text-[#52525B]">
            <span>Bank ledger amount</span>
            {caseDetail.primary_txn_id && (
              <span className="font-mono text-[11px] text-[#71717A]">
                {caseDetail.primary_txn_id}
              </span>
            )}
          </div>
          <p className="mt-1 font-mono text-2xl font-bold text-[#18181B]">
            {formatINR(caseDetail.amount_inr)}
          </p>
          <p className="mt-1 text-[11px] text-[#52525B]">
            Verified posted debit in core banking ledger
          </p>
        </div>

        <div className={discrepancy ? 'bg-rose-50/50 p-3.5' : 'bg-[#FAFAFA] p-3.5'}>
          <div className="flex items-center justify-between text-xs font-medium">
            <span className={discrepancy ? 'font-semibold text-[#BE123C]' : 'text-[#52525B]'}>
              Customer claimed amount
            </span>
            {discrepancy ? (
              <span className="inline-flex items-center gap-1 rounded border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-[10px] font-semibold text-[#BE123C]">
                <AlertTriangle className="h-3 w-3" />
                Mismatch
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-[#15803D]">
                <CheckCircle2 className="h-3 w-3" />
                Matches ledger
              </span>
            )}
          </div>
          <p
            className={`mt-1 font-mono text-2xl font-bold ${
              discrepancy ? 'text-[#BE123C]' : 'text-[#18181B]'
            }`}
          >
            {formatINR(caseDetail.claimed_amount_inr)}
          </p>
          {discrepancy ? (
            <p className="mt-1 font-mono text-[11px] font-semibold text-[#BE123C]">
              Variance: {diffAmount >= 0 ? '+' : ''}
              {formatINR(diffAmount)}
              {ratio !== null && ratio >= 1.5
                ? ` (${ratio.toFixed(1).replace(/\.0$/, '')}x ledger)`
                : ''}
            </p>
          ) : (
            <p className="mt-1 text-[11px] text-[#52525B]">
              Claim amount matches the core banking record
            </p>
          )}
        </div>
      </div>

      {/* Customer Claim Narrative */}
      <div className="mt-4 border-l-2 border-l-[#0F766E] bg-[#FAFAFA] py-2.5 pr-3.5 pl-3.5">
        <p className="text-xs font-semibold text-[#52525B]">Customer claim narrative</p>
        <p className="mt-1 max-w-[75ch] text-sm leading-relaxed text-[#18181B]">
          {caseDetail.customer_claim}
        </p>
      </div>
    </section>
  );
}
