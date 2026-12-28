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
  { id: 'with_evidence', label: 'With Evidence' },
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
    <aside className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs lg:h-[calc(100vh-118px)]">
      {/* Queue header */}
      <div className="border-b border-slate-100 p-4">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Dispute Queue</h2>
            <p className="text-xs text-slate-500">Select a case to investigate</p>
          </div>
          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
            {filteredCases.length} / {cases.length}
          </span>
        </div>

        {/* Search input */}
        <div className="relative mb-3">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search case, customer, merchant…"
            aria-label="Search dispute cases"
            className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pr-8 pl-9 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-100"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="Clear search"
              className="absolute top-1/2 right-2.5 -translate-y-1/2 cursor-pointer text-slate-400 hover:text-slate-600"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Filter chips */}
        <div className="flex flex-wrap gap-1.5">
          {FILTER_OPTIONS.map((opt) => {
            const active = activeFilter === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onFilterChange(opt.id)}
                className={`cursor-pointer rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                  active
                    ? 'border-indigo-600 bg-indigo-600 text-white shadow-xs'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Scrollable case list */}
      <div className="fg-scroll flex-1 space-y-2 overflow-y-auto p-3">
        {loading ? (
          <div className="space-y-2.5 p-1">
            {[1, 2, 3, 4, 5].map((i) => (
              <div
                key={i}
                className="h-24 animate-pulse rounded-xl border border-slate-100 bg-slate-100/70"
              />
            ))}
          </div>
        ) : filteredCases.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-8 text-center">
            <p className="text-xs font-medium text-slate-700">No matching cases</p>
            <p className="mt-1 text-[11px] text-slate-500">
              Try clearing your search or switching filter chips.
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
                className={`group w-full cursor-pointer rounded-xl border p-3 text-left transition ${
                  selected
                    ? 'border-indigo-500 bg-indigo-50/50 ring-1 ring-indigo-500/30'
                    : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/70'
                }`}
              >
                {/* Top row: Case ID + status/risk pill */}
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-[11px] font-semibold text-indigo-700">
                      {c.case_id}
                    </span>
                    {c.is_custom && (
                      <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700">
                        Custom
                      </span>
                    )}
                  </div>

                  {c.triage_status === 'triaged' && c.latest_band ? (
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${riskMeta.badgeClass}`}
                    >
                      {riskMeta.label}
                      {c.latest_score !== null && <span>&middot; {c.latest_score}</span>}
                    </span>
                  ) : (
                    <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-medium text-slate-500">
                      Needs Review
                    </span>
                  )}
                </div>

                {/* Title */}
                <p className="line-clamp-2 text-[13px] leading-snug font-semibold text-slate-900">
                  {c.title}
                </p>

                {/* Customer + Segment */}
                <div className="mt-1.5 flex items-center gap-1.5 text-xs text-slate-600">
                  {isSme ? (
                    <Building2 className="h-3.5 w-3.5 shrink-0 text-sky-600" />
                  ) : (
                    <User className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                  )}
                  <span className="truncate font-medium">{c.account_holder}</span>
                  <span
                    className={`shrink-0 rounded px-1.5 py-0.2 text-[10px] font-semibold ${
                      isSme ? 'bg-sky-50 text-sky-700' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {c.segment}
                  </span>
                </div>

                {/* Bottom metadata: channel, evidence count, amount */}
                <div className="mt-2.5 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${getChannelBadgeClasses(
                        c.channel,
                      )}`}
                    >
                      {formatChannelLabel(c.channel)}
                    </span>
                    {c.evidence_files.length > 0 && (
                      <span
                        title={`${c.evidence_files.length} evidence file(s) attached`}
                        className="inline-flex items-center gap-0.5 rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-medium text-slate-600"
                      >
                        <FileImage className="h-3 w-3 text-indigo-500" />
                        {c.evidence_files.length}
                      </span>
                    )}
                  </div>

                  <span className="text-xs font-bold tabular-nums text-slate-900">
                    {formatINR(c.amount_inr)}
                  </span>
                </div>

                {/* Discrepancy warning chip */}
                {discrepancy && (
                  <div className="mt-2 flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-semibold text-rose-700">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                    <span>Claimed {formatINR(c.claimed_amount_inr)}</span>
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
