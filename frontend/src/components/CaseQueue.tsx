import { AlertCircle, Building2, FileImage, Search, User, X } from 'lucide-react';
import type { CaseSummary, QueueFilter } from '../types';
import {
  formatChannelLabel,
  formatINR,
  getChannelBadgeClasses,
  getRiskBandMeta,
  hasAmountDiscrepancy,
} from '../utils/format';

interface CaseQueueProps {
  cases: CaseSummary[];
  selectedCaseId: string | null;
  searchQuery: string;
  activeFilter: QueueFilter;
  loading: boolean;
  onSelectCase: (caseId: string) => void;
  onSearchChange: (q: string) => void;
  onFilterChange: (filter: QueueFilter) => void;
}

const FILTER_OPTIONS: { id: QueueFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'with_evidence', label: 'Evidence' },
  { id: 'card', label: 'Card' },
  { id: 'upi', label: 'UPI' },
  { id: 'sme_neft', label: 'SME / NEFT' },
];

export function CaseQueue({
  cases,
  selectedCaseId,
  searchQuery,
  activeFilter,
  loading,
  onSelectCase,
  onSearchChange,
  onFilterChange,
}: CaseQueueProps) {
  const filteredCases = cases.filter((c) => {
    const channel = c.channel.toUpperCase();
    const segment = c.segment.toLowerCase();

    if (activeFilter === 'with_evidence' && c.evidence_files.length === 0) return false;
    if (activeFilter === 'card' && !channel.startsWith('CARD')) return false;
    if (activeFilter === 'upi' && channel !== 'UPI') return false;
    if (activeFilter === 'sme_neft' && segment !== 'sme' && channel !== 'NEFT') return false;

    const q = searchQuery.trim().toLowerCase();
    if (q) {
      const haystack = [
        c.case_id,
        c.title,
        c.account_holder,
        c.account_id,
        c.merchant_name,
        c.channel,
        c.segment,
        c.customer_claim,
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }

    return true;
  });

  return (
    <aside className="flex flex-col overflow-hidden rounded-xl border border-[#E4E4E7] bg-white lg:h-[calc(100dvh-118px)]">
      {/* Queue header */}
      <div className="border-b border-[#E4E4E7] p-4">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-[#18181B]">Dispute queue</h2>
            <p className="text-xs text-[#52525B]">Select a case to investigate</p>
          </div>
          <span className="rounded-md bg-[#F4F4F5] px-2 py-0.5 font-mono text-xs font-semibold text-[#18181B]">
            {filteredCases.length}/{cases.length}
          </span>
        </div>

        {/* Search input */}
        <div className="relative mb-3">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#71717A]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search case, customer, merchant..."
            aria-label="Search dispute cases"
            className="fg-interactive w-full rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] py-2 pr-8 pl-8 text-xs text-[#18181B] placeholder:text-[#71717A] focus:border-[#0F766E] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="Clear search"
              className="absolute top-1/2 right-2.5 -translate-y-1/2 cursor-pointer text-[#71717A] hover:text-[#18181B]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Connected filter tablist */}
        <div
          role="tablist"
          aria-label="Filter dispute queue"
          className="flex flex-wrap gap-1 rounded-lg border border-[#E4E4E7] bg-[#F4F4F5] p-0.5"
        >
          {FILTER_OPTIONS.map((opt) => {
            const active = activeFilter === opt.id;
            return (
              <div
                key={opt.id}
                role="tab"
                tabIndex={0}
                aria-selected={active}
                onClick={() => onFilterChange(opt.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onFilterChange(opt.id);
                  }
                }}
                className={`fg-interactive cursor-pointer rounded-md px-2 py-1 text-[11px] font-medium select-none ${
                  active
                    ? 'bg-white font-semibold text-[#0F766E] shadow-2xs ring-1 ring-[#E4E4E7]'
                    : 'text-[#52525B] hover:text-[#18181B]'
                }`}
              >
                {opt.label}
              </div>
            );
          })}
        </div>
      </div>

      {/* Scrollable ledger-style case list */}
      <div className="fg-scroll flex-1 divide-y divide-[#E4E4E7] overflow-y-auto">
        {loading ? (
          <div className="space-y-2.5 p-3">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="fg-skeleton h-24 rounded-lg border border-[#E4E4E7]" />
            ))}
          </div>
        ) : filteredCases.length === 0 ? (
          <div className="p-6 text-center">
            <p className="text-xs font-semibold text-[#18181B]">No matching cases</p>
            <p className="mt-1 text-xs text-[#52525B]">
              Clear your search filter or switch Data Scope in the top bar.
            </p>
          </div>
        ) : (
          filteredCases.map((c) => {
            const selected = c.case_id === selectedCaseId;
            const discrepancy = hasAmountDiscrepancy(c.amount_inr, c.claimed_amount_inr);
            const riskMeta = getRiskBandMeta(c.latest_band);
            const isSme = c.segment.toLowerCase() === 'sme';

            return (
              <button
                key={c.case_id}
                type="button"
                onClick={() => onSelectCase(c.case_id)}
                className={`fg-interactive relative w-full cursor-pointer px-4 py-3.5 text-left ${
                  selected
                    ? 'bg-[#F0FDFA]/80 shadow-[inset_3px_0_0_0_#0F766E]'
                    : 'bg-white hover:bg-[#FAFAFA]'
                }`}
              >
                {/* Top row: Case ID + Custom badge + Risk status */}
                <div className="mb-1 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-[11px] font-semibold text-[#0F766E]">
                      {c.case_id}
                    </span>
                    {c.is_custom && (
                      <span className="rounded border border-[#99F6E4] bg-[#F0FDFA] px-1.5 py-0.2 text-[10px] font-semibold text-[#0F766E]">
                        Custom
                      </span>
                    )}
                  </div>

                  {c.triage_status === 'triaged' && c.latest_band ? (
                    <span
                      className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-semibold ${riskMeta.badgeClass}`}
                    >
                      <span>{riskMeta.label}</span>
                      {c.latest_score !== null && (
                        <span className="font-mono">{c.latest_score}</span>
                      )}
                    </span>
                  ) : (
                    <span className="inline-flex items-center rounded border border-[#E4E4E7] bg-[#F4F4F5] px-1.5 py-0.5 text-[10px] font-medium text-[#52525B]">
                      Needs review
                    </span>
                  )}
                </div>

                {/* Title */}
                <p className="line-clamp-2 text-[13px] leading-snug font-semibold text-[#18181B]">
                  {c.title}
                </p>

                {/* Customer + Segment */}
                <div className="mt-1.5 flex items-center gap-1.5 text-xs text-[#52525B]">
                  {isSme ? (
                    <Building2 className="h-3.5 w-3.5 shrink-0 text-[#0F766E]" />
                  ) : (
                    <User className="h-3.5 w-3.5 shrink-0 text-[#71717A]" />
                  )}
                  <span className="truncate font-medium text-[#18181B]">{c.account_holder}</span>
                  <span className="shrink-0 font-mono text-[11px] text-[#71717A]">
                    · {c.segment}
                  </span>
                </div>

                {/* Bottom metadata: channel, evidence count, amount */}
                <div className="mt-2 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${getChannelBadgeClasses(
                        c.channel,
                      )}`}
                    >
                      {formatChannelLabel(c.channel)}
                    </span>
                    {c.evidence_files.length > 0 && (
                      <span
                        title={`${c.evidence_files.length} evidence file(s) attached`}
                        className="inline-flex items-center gap-1 rounded border border-[#E4E4E7] bg-[#FAFAFA] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[#52525B]"
                      >
                        <FileImage className="h-3 w-3 text-[#0F766E]" />
                        {c.evidence_files.length}
                      </span>
                    )}
                  </div>

                  <span className="font-mono text-xs font-semibold text-[#18181B]">
                    {formatINR(c.amount_inr)}
                  </span>
                </div>

                {/* Discrepancy warning */}
                {discrepancy && (
                  <div className="mt-2 flex items-center gap-1 rounded border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-medium text-[#BE123C]">
                    <AlertCircle className="h-3 w-3 shrink-0" />
                    <span>
                      Claimed <strong className="font-mono">{formatINR(c.claimed_amount_inr)}</strong>
                    </span>
                  </div>
                )}
              </button>
            );
          })
        )}
      </div>
    </aside>
  );
}
