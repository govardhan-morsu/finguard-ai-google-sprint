import { useEffect, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Eye,
  FileImage,
  FileText,
  Paperclip,
  X,
  ZoomIn,
} from 'lucide-react';
import { isImageFilename, isPdfFilename } from '../utils/format';

interface EvidenceViewerProps {
  evidenceFiles: string[];
  evidenceUrls: string[];
}

export function EvidenceViewer({ evidenceFiles, evidenceUrls }: EvidenceViewerProps) {
  const [lightbox, setLightbox] = useState<{ url: string; filename: string } | null>(null);
  const [expandedPdfs, setExpandedPdfs] = useState<Record<string, boolean>>({});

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

  const items = evidenceFiles.map((filename, index) => ({
    filename,
    url: evidenceUrls[index] || `/evidence/${encodeURIComponent(filename)}`,
  }));

  const isSingleFile = items.length === 1;

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Paperclip className="h-4 w-4 text-indigo-600" />
          <h3 className="text-sm font-semibold text-slate-900">Multimodal Evidence</h3>
        </div>
        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
          {items.length} {items.length === 1 ? 'file' : 'files'}
        </span>
      </div>

      {items.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-5 text-center">
          <p className="text-xs font-medium text-slate-600">
            No customer receipts or PDFs attached to this case.
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            Gemini AI evaluates this alert using core banking ledger records, device/IP telemetry,
            and account transaction history.
          </p>
        </div>
      ) : (
        <div
          className={`grid grid-cols-1 gap-4 ${
            isSingleFile ? '' : 'md:grid-cols-2'
          }`}
        >
          {items.map((item) => {
            if (isImageFilename(item.filename)) {
              return (
                <div
                  key={item.filename}
                  className={`group overflow-hidden rounded-xl border border-slate-200 bg-slate-50/50 transition hover:border-indigo-300 ${
                    isSingleFile ? 'sm:flex sm:items-stretch' : 'flex flex-col'
                  }`}
                >
                  {isSingleFile ? (
                    <>
                      <button
                        type="button"
                        onClick={() => setLightbox(item)}
                        className="relative flex w-full cursor-zoom-in items-center justify-center bg-slate-100/80 p-3 focus:outline-none sm:w-64 sm:shrink-0 sm:border-r sm:border-slate-200/80"
                      >
                        <img
                          src={item.url}
                          alt={`Evidence: ${item.filename}`}
                          className="max-h-60 w-full rounded-lg object-contain transition group-hover:scale-[1.01]"
                        />
                      </button>

                      <div className="flex flex-1 flex-col justify-between gap-3 bg-white p-4">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
                              <FileImage className="h-4 w-4" />
                            </span>
                            <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700">
                              Image Attachment
                            </span>
                          </div>
                          <p className="mt-2.5 break-words font-mono text-xs font-semibold text-slate-900">
                            {item.filename}
                          </p>
                          <p className="mt-1 text-xs leading-relaxed text-slate-500">
                            Customer-submitted image evidence cross-verified against the core
                            banking ledger by Gemini Helium.
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setLightbox(item)}
                            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white shadow-2xs transition hover:bg-indigo-700"
                          >
                            <ZoomIn className="h-3.5 w-3.5" />
                            <span>Inspect Full Image</span>
                          </button>
                          <a
                            href={item.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                          >
                            <span>Open in Tab</span>
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        </div>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="flex items-start justify-between gap-2 border-b border-slate-200/80 bg-white px-3 py-2.5">
                        <div className="flex min-w-0 items-start gap-2">
                          <FileImage className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
                          <span className="break-all font-mono text-xs font-medium leading-snug text-slate-800">
                            {item.filename}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setLightbox(item)}
                          className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold text-indigo-600 hover:bg-indigo-50"
                        >
                          <ZoomIn className="h-3.5 w-3.5" />
                          Zoom
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => setLightbox(item)}
                        className="relative block flex-1 cursor-zoom-in bg-slate-100/70 p-2.5 focus:outline-none"
                      >
                        <img
                          src={item.url}
                          alt={`Evidence: ${item.filename}`}
                          className="mx-auto max-h-60 w-full rounded-lg object-contain transition group-hover:scale-[1.01]"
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
                  className="flex flex-col justify-between overflow-hidden rounded-xl border border-slate-200 bg-white"
                >
                  <div
                    className={`flex flex-1 flex-col justify-between gap-4 p-4 ${
                      isSingleFile ? 'sm:flex-row sm:items-center' : ''
                    }`}
                  >
                    <div className="flex items-start gap-3.5">
                      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-rose-200 bg-rose-50 text-rose-600 shadow-2xs">
                        <FileText className="h-6 w-6" />
                      </div>
                      <div className="min-w-0">
                        <span className="inline-flex items-center rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-rose-700">
                          Bank Statement / PDF Document
                        </span>
                        <p className="mt-1.5 break-all font-mono text-xs font-semibold leading-snug text-slate-900">
                          {item.filename}
                        </p>
                        <p className="mt-1 text-xs leading-relaxed text-slate-500">
                          Full PDF pages are rendered and cross-checked against ledger entries
                          during Gemini AI triage.
                        </p>
                      </div>
                    </div>

                    <div
                      className={`flex flex-wrap items-center gap-2 ${
                        isSingleFile ? 'shrink-0' : 'border-t border-slate-100 pt-3'
                      }`}
                    >
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-2xs transition hover:bg-indigo-700"
                      >
                        <span>Open PDF</span>
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>

                      <button
                        type="button"
                        onClick={() => togglePdfPreview(item.filename)}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
                      >
                        <Eye className="h-3.5 w-3.5 text-slate-500" />
                        <span>{inlineOpen ? 'Hide preview' : 'Inline preview'}</span>
                        {inlineOpen ? (
                          <ChevronUp className="h-3.5 w-3.5 text-slate-400" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
                        )}
                      </button>
                    </div>
                  </div>

                  {inlineOpen && (
                    <div className="border-t border-slate-200 bg-slate-50 p-2.5">
                      <iframe
                        src={`${item.url}#toolbar=0&navpanes=0`}
                        title={`PDF Preview: ${item.filename}`}
                        className="h-72 w-full rounded-lg border border-slate-200 bg-white"
                      />
                    </div>
                  )}
                </div>
              );
            }

            return (
              <div
                key={item.filename}
                className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3.5"
              >
                <span className="break-all font-mono text-xs text-slate-700">{item.filename}</span>
                <a
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-indigo-600 hover:underline"
                >
                  Open <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            );
          })}
        </div>
      )}

      {/* Lightbox Modal for full-resolution image inspection */}
      {lightbox && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Evidence preview: ${lightbox.filename}`}
          onClick={() => setLightbox(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <div className="flex min-w-0 items-center gap-2">
                <FileImage className="h-4 w-4 shrink-0 text-indigo-600" />
                <span className="break-all font-mono text-xs font-semibold text-slate-800">
                  {lightbox.filename}
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <a
                  href={lightbox.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Open Original
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
                <button
                  type="button"
                  onClick={() => setLightbox(null)}
                  aria-label="Close zoom preview"
                  className="cursor-pointer rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-auto bg-slate-100 p-4">
              <img
                src={lightbox.url}
                alt={lightbox.filename}
                className="mx-auto max-h-[78vh] rounded-lg object-contain shadow-sm"
              />
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
