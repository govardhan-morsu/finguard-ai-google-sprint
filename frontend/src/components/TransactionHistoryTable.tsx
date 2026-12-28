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
    <section className="rounded-xl border border-[#E4E4E7] bg-white p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <History className="h-4 w-4 text-[#0F766E]" />
          <h3 className="text-sm font-semibold text-[#18181B]">Recent account ledger history</h3>
        </div>
        <span className="text-xs text-[#52525B]">
          Account <span className="font-mono font-semibold text-[#18181B]">{accountId}</span> ·{' '}
          <span className="font-mono">{transactions.length}</span> rows
        </span>
      </div>

      {transactions.length === 0 ? (
        <div className="rounded-lg border border-dashed border-[#E4E4E7] bg-[#FAFAFA] px-4 py-6 text-center text-xs text-[#52525B]">
          No historical transactions found for this account.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-[#E4E4E7]">
          <table className="w-full divide-y divide-[#E4E4E7] text-left text-xs">
            <thead className="bg-[#F4F4F5] text-[#52525B]">
              <tr>
                <th className="px-3 py-2.5 font-medium">Date &amp; TXN ID</th>
                <th className="px-3 py-2.5 font-medium">Merchant &amp; channel</th>
                <th className="px-3 py-2.5 font-medium">City &amp; device</th>
                <th className="px-3 py-2.5 text-right font-medium">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4E4E7] bg-white">
              {transactions.map((txn) => {
                const isPrimary = primaryTxnId && txn.txn_id === primaryTxnId;
                const isRelated = !isPrimary && relatedSet.has(txn.txn_id);
                const isUnknownDevice = (txn.device_id || '').toUpperCase().includes('UNK');

                return (
                  <tr
                    key={txn.txn_id}
                    className={
                      isPrimary
                        ? 'bg-rose-50/50'
                        : isRelated
                          ? 'bg-amber-50/40'
                          : 'hover:bg-[#FAFAFA]'
                    }
                  >
                    <td className="whitespace-nowrap px-3 py-2.5 align-top">
                      <div className="font-mono font-medium text-[#18181B]">
                        {formatISTTimestamp(txn.timestamp_ist, true).replace(' IST', '')}
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5">
                        <span className="font-mono text-[11px] text-[#71717A]">{txn.txn_id}</span>
                        {isPrimary && (
                          <span className="rounded border border-rose-200 bg-rose-50 px-1.5 py-0.2 text-[10px] font-semibold text-[#BE123C]">
                            Disputed
                          </span>
                        )}
                        {isRelated && (
                          <span className="rounded border border-amber-200 bg-amber-50 px-1.5 py-0.2 text-[10px] font-semibold text-[#B45309]">
                            Related
                          </span>
                        )}
                        {txn.is_custom && (
                          <span className="rounded border border-[#99F6E4] bg-[#F0FDFA] px-1.5 py-0.2 text-[10px] font-semibold text-[#0F766E]">
                            Custom
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="px-3 py-2.5 align-top">
                      <div className="font-semibold leading-snug text-[#18181B]">
                        {txn.merchant_name}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <span
                          className={`rounded border px-1.5 py-0.2 text-[10px] font-medium ${getChannelBadgeClasses(
                            txn.channel,
                          )}`}
                        >
                          {formatChannelLabel(txn.channel)}
                        </span>
                        {txn.mcc_category && (
                          <span className="text-[11px] text-[#52525B]">
                            {txn.mcc_category}
                            {txn.mcc ? (
                              <span className="font-mono"> · {txn.mcc}</span>
                            ) : null}
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="whitespace-nowrap px-3 py-2.5 align-top">
                      <div className="inline-flex items-center gap-1 text-[#18181B]">
                        <MapPin className="h-3 w-3 shrink-0 text-[#71717A]" />
                        <span>{txn.city || 'N/A'}</span>
                      </div>
                      <div className="mt-0.5">
                        <span
                          className={`inline-flex items-center gap-1 font-mono text-[11px] ${
                            isUnknownDevice
                              ? 'rounded border border-rose-200 bg-rose-50 px-1.5 py-0.2 font-semibold text-[#BE123C]'
                              : 'text-[#71717A]'
                          }`}
                        >
                          <Smartphone className="h-3 w-3 shrink-0" />
                          {txn.device_id || 'N/A'}
                        </span>
                      </div>
                    </td>

                    <td className="whitespace-nowrap px-3 py-2.5 text-right align-top font-mono font-semibold text-[#18181B]">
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
