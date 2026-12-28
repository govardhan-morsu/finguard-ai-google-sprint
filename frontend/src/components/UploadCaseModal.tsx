import { useEffect, useRef, useState, type DragEvent, type FormEvent } from 'react';
import { AlertCircle, FileCheck, Loader2, Trash2, UploadCloud, X } from 'lucide-react';
import type { UploadCustomCasePayload } from '../types';

interface UploadCaseModalProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (payload: UploadCustomCasePayload) => Promise<void>;
}

const ALLOWED_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.pdf'];
const MAX_FILE_BYTES = 10 * 1024 * 1024;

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
      setError('Unsupported file format. Upload a PNG, JPG, JPEG, or PDF file.');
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
      setError('Complete all required fields.');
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/60 p-4 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-[#E4E4E7] bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-[#E4E4E7] px-5 py-4">
          <div>
            <h2 id="upload-case-title" className="text-base font-bold text-[#18181B]">
              Quick custom dispute upload
            </h2>
            <p className="text-xs text-[#52525B]">
              Create a single synthetic dispute transaction and attach an optional evidence file.
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close modal"
            className="fg-interactive cursor-pointer rounded-lg p-1.5 text-[#52525B] hover:bg-[#F4F4F5] hover:text-[#18181B]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="fg-scroll flex-1 space-y-4 overflow-y-auto p-5">
          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-[#BE123C]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-[#18181B]">Case title *</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Altered restaurant bill dispute - Jubilee Hills"
              className="fg-interactive w-full rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] px-3 py-2 text-sm text-[#18181B] placeholder:text-[#71717A] focus:border-[#0F766E] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#18181B]">
                Account holder name *
              </label>
              <input
                type="text"
                required
                value={accountHolder}
                onChange={(e) => setAccountHolder(e.target.value)}
                placeholder="Meera Krishnan"
                className="fg-interactive w-full rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] px-3 py-2 text-sm text-[#18181B] placeholder:text-[#71717A] focus:border-[#0F766E] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#18181B]">
                Merchant / payee name *
              </label>
              <input
                type="text"
                required
                value={merchantName}
                onChange={(e) => setMerchantName(e.target.value)}
                placeholder="Deccan Bistro Pvt Ltd"
                className="fg-interactive w-full rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] px-3 py-2 text-sm text-[#18181B] placeholder:text-[#71717A] focus:border-[#0F766E] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#18181B]">
                Customer segment
              </label>
              <select
                value={segment}
                onChange={(e) => setSegment(e.target.value)}
                className="fg-interactive w-full rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] px-3 py-2 text-sm text-[#18181B] focus:border-[#0F766E] focus:bg-white focus:outline-none"
              >
                <option value="Retail">Retail</option>
                <option value="SME">SME</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#18181B]">
                Payment channel
              </label>
              <select
                value={channel}
                onChange={(e) => setChannel(e.target.value)}
                className="fg-interactive w-full rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] px-3 py-2 text-sm text-[#18181B] focus:border-[#0F766E] focus:bg-white focus:outline-none"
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
              <label className="mb-1 block text-xs font-medium text-[#18181B]">
                Bank ledger amount (INR) *
              </label>
              <input
                type="number"
                required
                min="1"
                step="0.01"
                value={amountInr}
                onChange={(e) => setAmountInr(e.target.value)}
                placeholder="4850"
                className="fg-interactive w-full rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] px-3 py-2 font-mono text-sm text-[#18181B] placeholder:text-[#71717A] focus:border-[#0F766E] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#18181B]">
                Customer claimed amount (INR, optional)
              </label>
              <input
                type="number"
                min="1"
                step="0.01"
                value={claimedAmountInr}
                onChange={(e) => setClaimedAmountInr(e.target.value)}
                placeholder="Defaults to ledger amount"
                className="fg-interactive w-full rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] px-3 py-2 font-mono text-sm text-[#18181B] placeholder:text-[#71717A] focus:border-[#0F766E] focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#18181B]">
              Customer claim narrative *
            </label>
            <textarea
              required
              rows={3}
              value={customerClaim}
              onChange={(e) => setCustomerClaim(e.target.value)}
              placeholder="Describe the customer dispute, merchant invoice discrepancy, or alert context..."
              className="fg-interactive w-full rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] px-3 py-2 text-sm text-[#18181B] placeholder:text-[#71717A] focus:border-[#0F766E] focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#18181B]">
              Evidence attachment (.png, .jpg, .jpeg, .pdf - max 10 MB)
            </label>

            {file ? (
              <div className="flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50/60 px-3.5 py-3">
                <div className="flex min-w-0 items-center gap-2.5">
                  <FileCheck className="h-5 w-5 shrink-0 text-[#15803D]" />
                  <div className="min-w-0">
                    <p className="truncate font-mono text-xs font-semibold text-[#18181B]">
                      {file.name}
                    </p>
                    <p className="font-mono text-[11px] text-[#52525B]">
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
                  className="fg-interactive cursor-pointer rounded-lg p-1.5 text-[#52525B] hover:bg-rose-50 hover:text-[#BE123C]"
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
                className={`fg-interactive flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed px-4 py-6 text-center ${
                  dragActive
                    ? 'border-[#0F766E] bg-[#F0FDFA]'
                    : 'border-[#D4D4D8] bg-[#FAFAFA] hover:border-[#0F766E] hover:bg-white'
                }`}
              >
                <UploadCloud className="h-6 w-6 text-[#0F766E]" />
                <p className="mt-2 text-xs font-semibold text-[#18181B]">
                  Drop a receipt or bank statement here, or click to browse
                </p>
                <p className="mt-0.5 text-[11px] text-[#52525B]">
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

          <div className="flex items-center justify-end gap-2.5 border-t border-[#E4E4E7] pt-4">
            <button
              type="button"
              disabled={submitting}
              onClick={handleClose}
              className="fg-interactive cursor-pointer rounded-lg border border-[#E4E4E7] bg-white px-4 py-2 text-xs font-semibold text-[#18181B] hover:bg-[#F4F4F5]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="fg-interactive fg-btn-press inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#0F766E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#115E59] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>{submitting ? 'Creating case...' : 'Create & Open Case'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
