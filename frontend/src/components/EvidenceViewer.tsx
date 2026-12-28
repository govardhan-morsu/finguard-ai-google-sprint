import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Eye,
  FileImage,
  FileText,
  Loader2,
  Paperclip,
  Plus,
  UploadCloud,
  X,
  ZoomIn,
} from 'lucide-react';
import { attachCaseEvidences, uploadEvidenceFiles, withAuthToken } from '../api';
import type { CaseDetail } from '../types';
import { isImageFilename, isPdfFilename } from '../utils/format';

interface EvidenceViewerProps {
  caseId: string;
  evidenceFiles: string[];
  evidenceUrls: string[];
  onCaseDetailUpdated: (updated: CaseDetail) => void;
}

const ALLOWED_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.pdf'];
const MAX_FILE_BYTES = 10 * 1024 * 1024;

export function EvidenceViewer({
  caseId,
  evidenceFiles,
  evidenceUrls,
  onCaseDetailUpdated,
}: EvidenceViewerProps) {
  const [lightbox, setLightbox] = useState<{ url: string; filename: string } | null>(null);
  const [expandedPdfs, setExpandedPdfs] = useState<Record<string, boolean>>({});

  // Inline "+ Attach Evidence" drawer state
  const [attachOpen, setAttachOpen] = useState(false);
  const [docType, setDocType] = useState('Receipt / Invoice');
  const [uploading, setUploading] = useState(false);
  const [attachMessage, setAttachMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null,
  );
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setAttachOpen(false);
    setAttachMessage(null);
  }, [caseId]);

  useEffect(() => {
    if (!lightbox) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightbox(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightbox]);

  const togglePdfPreview = (filename: string) => {
    setExpandedPdfs((prev) => ({ ...prev, [filename]: !prev[filename] }));
  };

  const handleUploadAndAttach = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setAttachMessage(null);

    const files = Array.from(fileList);
    for (const f of files) {
      const lower = f.name.toLowerCase();
      if (!ALLOWED_EXTENSIONS.some((ext) => lower.endsWith(ext))) {
        setAttachMessage({
          type: 'err',
          text: `Unsupported file "${f.name}". Upload PNG, JPG, JPEG, or PDF.`,
        });
        return;
      }
      if (f.size === 0 || f.size > MAX_FILE_BYTES) {
        setAttachMessage({
          type: 'err',
          text: `File "${f.name}" must be non-empty and under 10 MB.`,
        });
        return;
      }
    }

    setUploading(true);
    try {
      const uploaded = await uploadEvidenceFiles({
        files,
        doc_type: docType,
        notes: `Attached directly to ${caseId}`,
      });
      const filenames = uploaded.evidences.map((e) => e.filename);
      const updatedDetail = await attachCaseEvidences(caseId, filenames);
      onCaseDetailUpdated(updatedDetail);
      setAttachOpen(false);
      setAttachMessage({
        type: 'ok',
        text: `Attached ${filenames.length} ${filenames.length === 1 ? 'file' : 'files'} to ${caseId}. Re-run Gemini Triage above to include in scoring.`,
      });
    } catch (err) {
      setAttachMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to upload and attach evidence.',
      });
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const items = evidenceFiles.map((filename, index) => {
    const rawUrl = evidenceUrls[index] || `/evidence/${encodeURIComponent(filename)}`;
    return {
      filename,
      url: withAuthToken(rawUrl),
    };
  });

  const isSingleFile = items.length === 1;

  return (
    <section className="rounded-xl border border-[#E4E4E7] bg-white p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Paperclip className="h-4 w-4 text-[#0F766E]" />
          <h3 className="text-sm font-semibold text-[#18181B]">Multimodal evidence</h3>
          <span className="rounded bg-[#F4F4F5] px-2 py-0.5 font-mono text-xs font-medium text-[#52525B]">
            {items.length} {items.length === 1 ? 'file' : 'files'}
          </span>
        </div>

        <button
          type="button"
          onClick={() => {
            setAttachOpen((prev) => !prev);
            setAttachMessage(null);
          }}
          className="fg-interactive fg-btn-press inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#E4E4E7] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#0F766E] hover:border-[#0F766E] hover:bg-[#F0FDFA]"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>{attachOpen ? 'Cancel' : 'Attach evidence'}</span>
        </button>
      </div>

      {attachMessage && (
        <div
          className={`mb-3 flex items-center gap-2 rounded-lg border px-3 py-2 text-xs ${
            attachMessage.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-[#15803D]'
              : 'border-rose-200 bg-rose-50 text-[#BE123C]'
          }`}
        >
          {attachMessage.type === 'ok' ? (
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
          ) : (
            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          )}
          <span>{attachMessage.text}</span>
        </div>
      )}

      {attachOpen && (
        <div className="mb-4 rounded-lg border border-[#99F6E4] bg-[#F0FDFA]/60 p-3.5">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#18181B]">
              Upload &amp; link evidence to <span className="font-mono">{caseId}</span>
            </span>
            <select
              value={docType}
              onChange={(e) => setDocType(e.target.value)}
              className="rounded-md border border-[#E4E4E7] bg-white px-2 py-1 text-xs text-[#18181B] focus:border-[#0F766E] focus:outline-none"
            >
              <option value="Receipt / Invoice">Receipt / Invoice</option>
              <option value="Bank Statement">Bank Statement</option>
              <option value="UPI Screenshot">UPI Screenshot</option>
              <option value="Travel Itinerary">Travel Itinerary</option>
            </select>
          </div>

          <div
            onClick={() => !uploading && fileInputRef.current?.click()}
            className="fg-interactive flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-[#0F766E]/50 bg-white px-4 py-4 text-center hover:border-[#0F766E]"
          >
            {uploading ? (
              <>
                <Loader2 className="h-5 w-5 animate-spin text-[#0F766E]" />
                <p className="mt-1.5 text-xs font-semibold text-[#18181B]">
                  Uploading to Evidence Vault and linking to case...
                </p>
              </>
            ) : (
              <>
                <UploadCloud className="h-5 w-5 text-[#0F766E]" />
                <p className="mt-1 text-xs font-semibold text-[#18181B]">
                  Select one or multiple PNG, JPG, or PDF files (max 10 MB each)
                </p>
              </>
            )}
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".png,.jpg,.jpeg,.pdf"
              onChange={(e) => void handleUploadAndAttach(e.target.files)}
              className="hidden"
            />
          </div>
        </div>
      )}

      {items.length === 0 ? (
        <div className="rounded-lg border border-dashed border-[#E4E4E7] bg-[#FAFAFA] px-4 py-5 text-center">
          <p className="text-xs font-semibold text-[#18181B]">
            No customer receipts or PDFs attached to this case
          </p>
          <p className="mt-1 text-xs text-[#52525B]">
            Gemini evaluates ledger history and telemetry, or select Attach evidence above to add
            supporting documents.
          </p>
        </div>
      ) : (
        <div className={`grid grid-cols-1 gap-4 ${isSingleFile ? '' : 'md:grid-cols-2'}`}>
          {items.map((item) => {
            if (isImageFilename(item.filename)) {
              return (
                <div
                  key={item.filename}
                  className={`fg-interactive group overflow-hidden rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] hover:border-[#0F766E] ${
                    isSingleFile ? 'sm:flex sm:items-stretch' : 'flex flex-col'
                  }`}
                >
                  {isSingleFile ? (
                    <>
                      <button
                        type="button"
                        onClick={() => setLightbox(item)}
                        className="relative flex w-full cursor-zoom-in items-center justify-center bg-[#F4F4F5] p-3 focus:outline-none sm:w-64 sm:shrink-0 sm:border-r sm:border-[#E4E4E7]"
                      >
                        <img
                          src={item.url}
                          alt={`Evidence: ${item.filename}`}
                          className="fg-interactive max-h-60 w-full rounded object-contain group-hover:scale-[1.01]"
                        />
                      </button>

                      <div className="flex flex-1 flex-col justify-between gap-3 bg-white p-4">
                        <div>
                          <div className="flex items-center gap-2">
                            <FileImage className="h-4 w-4 text-[#0F766E]" />
                            <span className="text-xs font-semibold text-[#0F766E]">
                              Image attachment
                            </span>
                          </div>
                          <p className="mt-2 break-words font-mono text-xs font-semibold text-[#18181B]">
                            {item.filename}
                          </p>
                          <p className="mt-1 text-xs leading-relaxed text-[#52525B]">
                            Customer-submitted image evidence cross-verified against the core
                            banking ledger by Gemini Helium.
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setLightbox(item)}
                            className="fg-interactive fg-btn-press inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#0F766E] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#115E59]"
                          >
                            <ZoomIn className="h-3.5 w-3.5" />
                            <span>Inspect full image</span>
                          </button>
                          <a
                            href={item.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="fg-interactive inline-flex items-center gap-1 rounded-lg border border-[#E4E4E7] bg-white px-3 py-1.5 text-xs font-medium text-[#18181B] hover:bg-[#F4F4F5]"
                          >
                            <span>Open in tab</span>
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        </div>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="flex items-start justify-between gap-2 border-b border-[#E4E4E7] bg-white px-3 py-2.5">
                        <div className="flex min-w-0 items-start gap-2">
                          <FileImage className="mt-0.5 h-4 w-4 shrink-0 text-[#0F766E]" />
                          <span className="break-all font-mono text-xs font-medium leading-snug text-[#18181B]">
                            {item.filename}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setLightbox(item)}
                          className="fg-interactive inline-flex shrink-0 cursor-pointer items-center gap-1 rounded px-2 py-1 text-[11px] font-semibold text-[#0F766E] hover:bg-[#F0FDFA]"
                        >
                          <ZoomIn className="h-3.5 w-3.5" />
                          <span>Zoom</span>
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => setLightbox(item)}
                        className="relative block flex-1 cursor-zoom-in bg-[#F4F4F5] p-2.5 focus:outline-none"
                      >
                        <img
                          src={item.url}
                          alt={`Evidence: ${item.filename}`}
                          className="fg-interactive mx-auto max-h-60 w-full rounded object-contain group-hover:scale-[1.01]"
                        />
                      </button>
                    </>
                  )}
                </div>
              );
            }

            if (isPdfFilename(item.filename)) {
              const inlineOpen = Boolean(expandedPdfs[item.filename]);
              return (
                <div
                  key={item.filename}
                  className="flex flex-col justify-between overflow-hidden rounded-lg border border-[#E4E4E7] bg-white"
                >
                  <div
                    className={`flex flex-1 flex-col justify-between gap-4 p-4 ${
                      isSingleFile ? 'sm:flex-row sm:items-center' : ''
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-[#BE123C]">
                        <FileText className="h-5 w-5" />
                      </div>
                      <div className="min-w-0">
                        <span className="text-xs font-semibold text-[#BE123C]">
                          PDF statement / document
                        </span>
                        <p className="mt-1 break-all font-mono text-xs font-semibold leading-snug text-[#18181B]">
                          {item.filename}
                        </p>
                        <p className="mt-1 text-xs leading-relaxed text-[#52525B]">
                          Full PDF pages are parsed and cross-checked against ledger entries during
                          Gemini triage.
                        </p>
                      </div>
                    </div>

                    <div
                      className={`flex flex-wrap items-center gap-2 ${
                        isSingleFile ? 'shrink-0' : 'border-t border-[#E4E4E7] pt-3'
                      }`}
                    >
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="fg-interactive fg-btn-press inline-flex items-center gap-1.5 rounded-lg bg-[#0F766E] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#115E59]"
                      >
                        <span>Open PDF</span>
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>

                      <button
                        type="button"
                        onClick={() => togglePdfPreview(item.filename)}
                        className="fg-interactive inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] px-3 py-1.5 text-xs font-medium text-[#18181B] hover:bg-[#F4F4F5]"
                      >
                        <Eye className="h-3.5 w-3.5 text-[#52525B]" />
                        <span>{inlineOpen ? 'Hide preview' : 'Inline preview'}</span>
                        {inlineOpen ? (
                          <ChevronUp className="h-3.5 w-3.5 text-[#71717A]" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5 text-[#71717A]" />
                        )}
                      </button>
                    </div>
                  </div>

                  {inlineOpen && (
                    <div className="border-t border-[#E4E4E7] bg-[#F4F4F5] p-2.5">
                      <iframe
                        src={`${item.url}#toolbar=0&navpanes=0`}
                        title={`PDF Preview: ${item.filename}`}
                        className="h-72 w-full rounded border border-[#E4E4E7] bg-white"
                      />
                    </div>
                  )}
                </div>
              );
            }

            return (
              <div
                key={item.filename}
                className="flex items-center justify-between gap-2 rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] p-3.5"
              >
                <span className="break-all font-mono text-xs text-[#18181B]">{item.filename}</span>
                <a
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-[#0F766E] hover:underline"
                >
                  Open <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            );
          })}
        </div>
      )}

      {/* Lightbox Modal */}
      {lightbox && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Evidence preview: ${lightbox.filename}`}
          onClick={() => setLightbox(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/75 p-4 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[92dvh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-[#E4E4E7] bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#E4E4E7] px-4 py-3">
              <div className="flex min-w-0 items-center gap-2">
                <FileImage className="h-4 w-4 shrink-0 text-[#0F766E]" />
                <span className="break-all font-mono text-xs font-semibold text-[#18181B]">
                  {lightbox.filename}
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <a
                  href={lightbox.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="fg-interactive inline-flex items-center gap-1 rounded-lg border border-[#E4E4E7] px-2.5 py-1.5 text-xs font-medium text-[#18181B] hover:bg-[#F4F4F5]"
                >
                  Open original
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
                <button
                  type="button"
                  onClick={() => setLightbox(null)}
                  aria-label="Close zoom preview"
                  className="fg-interactive cursor-pointer rounded-lg p-1.5 text-[#52525B] hover:bg-[#F4F4F5] hover:text-[#18181B]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-auto bg-[#F4F4F5] p-4">
              <img
                src={lightbox.url}
                alt={lightbox.filename}
                className="mx-auto max-h-[78dvh] rounded object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
