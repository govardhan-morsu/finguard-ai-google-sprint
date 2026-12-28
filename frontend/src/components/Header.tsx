import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Cpu,
  Plus,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type { HealthResponse, ModelsUsed } from '../types';
import { formatModelShortName } from '../utils/format';

interface HeaderProps {
  health: HealthResponse | null;
  activeModelsUsed: ModelsUsed | null;
  onOpenUpload: () => void;
}

export function Header({ health, activeModelsUsed, onOpenUpload }: HeaderProps) {
  const isMock = health?.mock_mode ?? false;
  const routing = health?.model_routing;

  const fastModel = activeModelsUsed?.pretriage || routing?.fast || 'gemini-4-hydrogen';
  const primaryModel = activeModelsUsed?.assessment || routing?.primary || 'gemini-helium';
  const orchestratorModel = activeModelsUsed?.actions || routing?.orchestrator || 'gemini-4-neon';
  const fallbackTriggered = Boolean(activeModelsUsed?.fallback_triggered);
  const fallbackReason =
    typeof activeModelsUsed?.fallback_reason === 'string'
      ? activeModelsUsed.fallback_reason
      : null;
  const hasTriageRun = Boolean(activeModelsUsed);

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
      {isMock && (
        <div className="border-b border-amber-200 bg-amber-50 px-4 py-1.5 text-center text-xs font-medium text-amber-900">
          <span className="inline-flex items-center gap-1.5">
            <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
            <span>
              <strong>MOCK MODE ACTIVE</strong> — Offline simulated responses enabled for UI
              development. Production runs with Live Gemini API (MOCK_MODE=0).
            </span>
          </span>
        </div>
      )}

      <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3 px-4 py-3 lg:px-5 xl:px-6">
        {/* Brand */}
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm shadow-indigo-200">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base font-bold tracking-tight text-slate-900">FinGuard AI</h1>
              {health ? (
                isMock ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-900">
                    <AlertTriangle className="h-3 w-3" />
                    MOCK MODE
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                    <span className="relative flex h-2 w-2">
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                      <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
                    </span>
                    Live Gemini API
                  </span>
                )
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-600">
                  Connecting…
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500">Fraud &amp; Dispute Triage Copilot</p>
          </div>
        </div>

        {/* AI Model Pipeline indicator */}
        <div className="hidden items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-1.5 lg:flex">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            <Cpu className="h-3.5 w-3.5 text-indigo-500" />
            <span>{hasTriageRun ? 'Models Used' : 'AI Pipeline'}</span>
          </div>

          <div className="flex items-center gap-1.5 text-xs">
            <span
              title={`Pre-triage: ${fastModel}`}
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-medium ${
                hasTriageRun
                  ? 'border-indigo-200 bg-indigo-50 text-indigo-700'
                  : 'border-slate-200 bg-white text-slate-700'
              }`}
            >
              {hasTriageRun && <CheckCircle2 className="h-3 w-3 text-indigo-600" />}
              {formatModelShortName(fastModel)}
            </span>

            <ArrowRight className="h-3 w-3 text-slate-400" />

            <span
              title={`Multimodal verification & scoring: ${primaryModel}`}
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-medium ${
                hasTriageRun
                  ? 'border-indigo-200 bg-indigo-50 text-indigo-700'
                  : 'border-slate-200 bg-white text-slate-700'
              }`}
            >
              {hasTriageRun && <CheckCircle2 className="h-3 w-3 text-indigo-600" />}
              {formatModelShortName(primaryModel)}
            </span>

            <ArrowRight className="h-3 w-3 text-slate-400" />

            <span
              title={`Action orchestration: ${orchestratorModel}`}
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-medium ${
                fallbackTriggered
                  ? 'border-amber-300 bg-amber-50 text-amber-800'
                  : hasTriageRun
                    ? 'border-indigo-200 bg-indigo-50 text-indigo-700'
                    : 'border-slate-200 bg-white text-slate-700'
              }`}
            >
              {hasTriageRun && !fallbackTriggered && (
                <Sparkles className="h-3 w-3 text-indigo-600" />
              )}
              {fallbackTriggered && <AlertTriangle className="h-3 w-3 text-amber-600" />}
              {formatModelShortName(orchestratorModel)}
            </span>

            {fallbackTriggered && (
              <span
                title={fallbackReason || 'Orchestrator fell back from Neon to Helium'}
                className="ml-1 inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800"
              >
                Fallback to Helium
              </span>
            )}
          </div>
        </div>

        {/* Upload CTA */}
        <div className="flex items-center gap-2.5">
          {health && (
            <span className="hidden text-xs text-slate-500 sm:inline">
              <strong className="font-semibold text-slate-700">{health.cases_loaded}</strong> cases
              &middot;{' '}
              <strong className="font-semibold text-slate-700">
                {health.transactions_loaded}
              </strong>{' '}
              ledger txns
            </span>
          )}
          <button
            type="button"
            onClick={onOpenUpload}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2"
          >
            <Plus className="h-4 w-4" />
            <span>Upload Custom Case</span>
          </button>
        </div>
      </div>
    </header>
  );
}
