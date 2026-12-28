import { useEffect } from 'react';
import { Check, ShieldCheck, X } from 'lucide-react';
import type { PrivacyPolicyResponse } from '../types';

interface PrivacyPolicyModalProps {
  open: boolean;
  policy: PrivacyPolicyResponse;
  onClose: () => void;
  onAcceptAndClose: () => void;
}

export function PrivacyPolicyModal({
  open,
  policy,
  onClose,
  onAcceptAndClose,
}: PrivacyPolicyModalProps) {
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="privacy-policy-modal-title"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/60 p-4 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-[#E4E4E7] bg-white shadow-xl"
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#E4E4E7] px-6 py-4">
          <div>
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 shrink-0 text-[#0F766E]" />
              <h2
                id="privacy-policy-modal-title"
                className="text-base font-semibold tracking-tight text-[#18181B]"
              >
                {policy.title}
              </h2>
            </div>
            <p className="mt-1 text-[13px] text-[#52525B]">
              Policy version{' '}
              <span className="font-mono font-medium text-[#18181B]">{policy.version}</span> ·
              Effective{' '}
              <span className="font-mono font-medium text-[#18181B]">{policy.effective_date}</span>
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close privacy policy dialog"
            className="fg-interactive cursor-pointer rounded-lg p-2 text-[#52525B] hover:bg-[#F4F4F5] hover:text-[#18181B]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="fg-scroll flex-1 space-y-5 overflow-y-auto px-6 py-5 text-sm leading-relaxed text-[#18181B]">
          {policy.summary_points.length > 0 && (
            <div className="rounded-lg border border-[#99F6E4] bg-[#F0FDFA] p-4">
              <h3 className="text-sm font-semibold text-[#0F766E]">Key disclosures summary</h3>
              <ul className="mt-2 space-y-1.5 text-[13px] leading-relaxed text-[#18181B]">
                {policy.summary_points.map((point, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#0F766E]" />
                    <span>{point}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="divide-y divide-[#E4E4E7]">
            {policy.sections.map((section, idx) => (
              <section key={idx} className={idx === 0 ? 'pb-4' : 'py-4'}>
                <h3 className="text-sm font-semibold text-[#18181B]">{section.heading}</h3>
                <p className="mt-1.5 text-[13px] leading-relaxed text-[#52525B]">{section.body}</p>
              </section>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-[#E4E4E7] bg-[#FAFAFA] px-6 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="fg-interactive fg-btn-press cursor-pointer rounded-lg border border-[#E4E4E7] bg-white px-4 py-2 text-[13px] font-medium text-[#18181B] hover:bg-[#F4F4F5]"
          >
            Close
          </button>
          <button
            type="button"
            onClick={onAcceptAndClose}
            className="fg-interactive fg-btn-press inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#0F766E] px-4 py-2 text-[13px] font-semibold text-white hover:bg-[#115E59] focus:outline-none focus:ring-2 focus:ring-[#0F766E] focus:ring-offset-2"
          >
            <Check className="h-4 w-4" />
            <span>Accept terms &amp; continue</span>
          </button>
        </div>
      </div>
    </div>
  );
}
