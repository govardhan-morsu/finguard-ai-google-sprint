import { History, MapPin, Smartphone } from 'lucide-react';
import type { Transaction } from '../types';
import {
  formatChannelLabel,
  formatINR,
  formatISTTimestamp,
  getChannelBadgeClasses,
} from '../utils/format';

interface TransactionHistoryTableProps {
  transactions: Transaction[];
  primaryTxnId?: string;
  relatedTxnIds?: string[];
  accountId: string;
}

export function TransactionHistoryTable({
  transactions,
  primaryTxnId,
  relatedTxnIds = [],
  accountId,
}: TransactionHistoryTableProps) {
  const relatedSet = new Set(relatedTxnIds);

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <History className="h-4 w-4 text-indigo-600" />
          <h3 className="text-sm font-semibold text-slate-900">Recent Account Ledger History</h3>
        </div>
        <span className="text-xs text-slate-500">
          Account <span className="font-mono font-semibold text-slate-700">{accountId}</span>{' '}
          &middot; Last {transactions.length} transactions
        </span>
      </div>

      {transactions.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-6 text-center text-xs text-slate-500">
          No historical transactions found for this account.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full divide-y divide-slate-200 text-left text-xs">
            <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-3 py-2.5">Date &amp; Time</th>
                <th className="px-3 py-2.5">Merchant &amp; Channel</th>
                <th className="px-3 py-2.5">City &amp; Device</th>
                <th className="px-3 py-2.5 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {transactions.map((txn) => {
                const isPrimary = primaryTxnId && txn.txn_id === primaryTxnId;
                const isRelated = !isPrimary && relatedSet.has(txn.txn_id);
                const isUnknownDevice = (txn.device_id || '').toUpperCase().includes('UNK');

                return (
                  <tr
                    key={txn.txn_id}
                    className={
                      isPrimary
                        ? 'bg-rose-50/60'
                        : isRelated
                          ? 'bg-amber-50/50'
                          : 'hover:bg-slate-50/70'
                    }
                  >
                    {/* Date & Time + TXN ID + Disputed/Related tag */}
                    <td className="whitespace-nowrap px-3 py-2.5 align-top">
                      <div className="font-medium text-slate-800">
                        {formatISTTimestamp(txn.timestamp_ist, true).replace(' IST', '')}
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5">
                        <span className="font-mono text-[10px] text-slate-400">{txn.txn_id}</span>
                        {isPrimary && (
                          <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700">
                            Disputed
                          </span>
                        )}
                        {isRelated && (
                          <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                            Related
                          </span>
                        )}
                      </div>
                    </td>

                    {/* Merchant + Channel/MCC subtext */}
                    <td className="px-3 py-2.5 align-top">
                      <div className="font-semibold leading-snug text-slate-900">
                        {txn.merchant_name}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <span
                          className={`rounded border px-1.5 py-0.2 text-[10px] font-semibold ${getChannelBadgeClasses(
                            txn.channel,
                          )}`}
                        >
                          {formatChannelLabel(txn.channel)}
                        </span>
                        {txn.mcc_category && (
                          <span className="text-[11px] text-slate-500">
                            {txn.mcc_category}
                            {txn.mcc ? ` · ${txn.mcc}` : ''}
                          </span>
                        )}
                      </div>
                    </td>

                    {/* City + Device ID */}
                    <td className="whitespace-nowrap px-3 py-2.5 align-top">
                      <div className="inline-flex items-center gap-1 text-slate-700">
                        <MapPin className="h-3 w-3 shrink-0 text-slate-400" />
                        <span>{txn.city || '—'}</span>
                      </div>
                      <div className="mt-0.5">
                        <span
                          className={`inline-flex items-center gap-1 font-mono text-[10px] ${
                            isUnknownDevice
                              ? 'rounded bg-rose-100 px-1.5 py-0.5 font-semibold text-rose-700'
                              : 'text-slate-500'
                          }`}
                        >
                          <Smartphone className="h-3 w-3 shrink-0" />
                          {txn.device_id || '—'}
                        </span>
                      </div>
                    </td>

                    {/* Right-aligned Amount — always visible without horizontal scrolling */}
                    <td className="whitespace-nowrap px-3 py-2.5 text-right align-top font-bold tabular-nums text-slate-900">
                      {formatINR(txn.amount_inr)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
