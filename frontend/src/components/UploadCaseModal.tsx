import { useEffect, useRef, useState, type DragEvent, type FormEvent } from 'react';
import { AlertCircle, FileCheck, Loader2, Trash2, UploadCloud, X } from 'lucide-react';
import type { UploadCustomCasePayload } from '../types';

interface UploadCaseModalProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (payload: UploadCustomCasePayload) => Promise<void>;
}

const ALLOWED_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.pdf'];
const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

export function UploadCaseModal({ open, onClose, onSubmit }: UploadCaseModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [title, setTitle] = useState('');
  const [accountHolder, setAccountHolder] = useState('');
  const [segment, setSegment] = useState('Retail');
  const [channel, setChannel] = useState('CARD_POS');
  const [amountInr, setAmountInr] = useState('');
  const [claimedAmountInr, setClaimedAmountInr] = useState('');
  const [merchantName, setMerchantName] = useState('');
  const [customerClaim, setCustomerClaim] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        setError(null);
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, submitting, onClose]);

  if (!open) return null;

  const validateAndSetFile = (candidate: File | null) => {
    setError(null);
    if (!candidate) {
      setFile(null);
      return;
    }
    const lower = candidate.name.toLowerCase();
    const hasValidExt = ALLOWED_EXTENSIONS.some((ext) => lower.endsWith(ext));
    if (!hasValidExt) {
      setError('Unsupported file format. Please upload a PNG, JPG, JPEG, or PDF file.');
      return;
    }
    if (candidate.size === 0) {
      setError('Selected file is empty.');
      return;
    }
    if (candidate.size > MAX_FILE_BYTES) {
      setError('File exceeds the 10 MB maximum size limit.');
      return;
    }
    setFile(candidate);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    const dropped = e.dataTransfer.files?.[0] ?? null;
    validateAndSetFile(dropped);
  };

  const resetForm = () => {
    setTitle('');
    setAccountHolder('');
    setSegment('Retail');
    setChannel('CARD_POS');
    setAmountInr('');
    setClaimedAmountInr('');
    setMerchantName('');
    setCustomerClaim('');
    setFile(null);
    setError(null);
  };

  const handleClose = () => {
    if (submitting) return;
    setError(null);
    onClose();
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    const parsedAmount = Number(amountInr);
    if (!title.trim() || !accountHolder.trim() || !merchantName.trim() || !customerClaim.trim()) {
      setError('Please complete all required fields.');
      return;
    }
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setError('Bank ledger amount must be a positive number.');
      return;
    }

    let parsedClaimed: number | undefined;
    if (claimedAmountInr.trim() !== '') {
      parsedClaimed = Number(claimedAmountInr);
      if (!Number.isFinite(parsedClaimed) || parsedClaimed <= 0) {
        setError('Customer claimed amount must be a positive number if provided.');
        return;
      }
    }

    setSubmitting(true);
    try {
      await onSubmit({
        title: title.trim(),
        account_holder: accountHolder.trim(),
        segment,
        channel,
        amount_inr: parsedAmount,
        claimed_amount_inr: parsedClaimed,
        merchant_name: merchantName.trim(),
        customer_claim: customerClaim.trim(),
        file,
      });
      resetForm();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload custom case.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="upload-case-title"
      onClick={handleClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div>
            <h2 id="upload-case-title" className="text-base font-bold text-slate-900">
              Upload Custom Dispute Case
            </h2>
            <p className="text-xs text-slate-500">
              Create a synthetic test dispute with an optional receipt image or PDF bank statement.
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close modal"
            className="cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="fg-scroll flex-1 space-y-4 overflow-y-auto p-5">
          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Case Title <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Altered Restaurant Bill Dispute — Jubilee Hills"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-100"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Account Holder Name <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                value={accountHolder}
                onChange={(e) => setAccountHolder(e.target.value)}
                placeholder="e.g., Meera Krishnan"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-100"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Merchant / Payee Name <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                value={merchantName}
                onChange={(e) => setMerchantName(e.target.value)}
                placeholder="e.g., Deccan Bistro Pvt Ltd"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-100"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Customer Segment
              </label>
              <select
                value={segment}
                onChange={(e) => setSegment(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-indigo-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-100"
              >
                <option value="Retail">Retail</option>
                <option value="SME">SME</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Payment Channel
              </label>
              <select
                value={channel}
                onChange={(e) => setChannel(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-indigo-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-100"
              >
                <option value="CARD_POS">Card POS</option>
                <option value="CARD_ECOM">Card E-com</option>
                <option value="UPI">UPI</option>
                <option value="NEFT">NEFT</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Bank Ledger Amount (₹) <span className="text-rose-500">*</span>
              </label>
              <input
                type="number"
                required
                min="1"
                step="0.01"
                value={amountInr}
                onChange={(e) => setAmountInr(e.target.value)}
                placeholder="e.g., 4850"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-100"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Customer Claimed Amount (₹){' '}
                <span className="font-normal text-slate-400">(optional)</span>
              </label>
              <input
                type="number"
                min="1"
                step="0.01"
                value={claimedAmountInr}
                onChange={(e) => setClaimedAmountInr(e.target.value)}
                placeholder="Defaults to ledger amount"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-100"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Customer Claim / Dispute Summary <span className="text-rose-500">*</span>
            </label>
            <textarea
              required
              rows={3}
              value={customerClaim}
              onChange={(e) => setCustomerClaim(e.target.value)}
              placeholder="Describe the customer dispute, merchant invoice discrepancy, or alert context…"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-100"
            />
          </div>

          {/* Drag-and-drop file upload */}
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Evidence Attachment{' '}
              <span className="font-normal text-slate-400">
                (.png, .jpg, .jpeg, .pdf — max 10 MB)
              </span>
            </label>

            {file ? (
              <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50/60 px-3.5 py-3">
                <div className="flex min-w-0 items-center gap-2.5">
                  <FileCheck className="h-5 w-5 shrink-0 text-emerald-600" />
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-slate-800">{file.name}</p>
                    <p className="text-[11px] text-slate-500">
                      {(file.size / 1024).toFixed(1)} KB
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setFile(null);
                    if (fileInputRef.current) fileInputRef.current.value = '';
                  }}
                  aria-label="Remove file"
                  className="cursor-pointer rounded-lg p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-600"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-6 text-center transition ${
                  dragActive
                    ? 'border-indigo-500 bg-indigo-50/60'
                    : 'border-slate-200 bg-slate-50/70 hover:border-indigo-300 hover:bg-slate-50'
                }`}
              >
                <UploadCloud className="h-7 w-7 text-indigo-500" />
                <p className="mt-2 text-xs font-semibold text-slate-700">
                  Drag &amp; drop a receipt or bank statement, or click to browse
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Supports PNG, JPG, JPEG, and PDF up to 10 MB
                </p>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".png,.jpg,.jpeg,.pdf"
                  onChange={(e) => validateAndSetFile(e.target.files?.[0] ?? null)}
                  className="hidden"
                />
              </div>
            )}
          </div>

          {/* Footer actions */}
          <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
            <button
              type="button"
              disabled={submitting}
              onClick={handleClose}
              className="cursor-pointer rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>{submitting ? 'Creating Case…' : 'Create & Open Case'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
