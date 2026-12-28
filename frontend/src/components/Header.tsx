import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Database,
  Loader2,
  LogOut,
  Plus,
  RotateCcw,
  ShieldCheck,
  User,
} from 'lucide-react';
import type {
  DataScope,
  HealthResponse,
  ModelsUsed,
  UserProfile,
  WorkspaceStats,
  WorkspaceView,
} from '../types';
import { formatModelShortName } from '../utils/format';

interface HeaderProps {
  health: HealthResponse | null;
  user: UserProfile;
  workspaceStats: WorkspaceStats | null;
  activeView: WorkspaceView;
  onChangeView: (view: WorkspaceView) => void;
  dataScope: DataScope;
  onChangeScope: (scope: DataScope) => void;
  activeModelsUsed: ModelsUsed | null;
  onRaiseDispute: () => void;
  onResetWorkspace: () => Promise<void>;
  onLogout: () => Promise<void>;
}

const SCOPE_OPTIONS: { id: DataScope; label: string }[] = [
  { id: 'all', label: 'All Data' },
  { id: 'custom', label: 'My Uploads' },
  { id: 'baseline', label: 'Baseline' },
];

export function Header({
  health,
  user,
  workspaceStats,
  activeView,
  onChangeView,
  dataScope,
  onChangeScope,
  activeModelsUsed,
  onRaiseDispute,
  onResetWorkspace,
  onLogout,
}: HeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetting, setResetting] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
        setConfirmReset(false);
      }
    };
    window.addEventListener('mousedown', handleOutside);
    return () => window.removeEventListener('mousedown', handleOutside);
  }, [menuOpen]);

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

  const dbBackendLabel =
    health?.db_backend === 'firestore'
      ? 'Firestore'
      : health?.db_backend === 'sqlite'
        ? 'SQLite'
        : '3-Tier DB';

  const customTotal = workspaceStats
    ? workspaceStats.custom_cases +
      workspaceStats.custom_transactions +
      workspaceStats.custom_evidences
    : 0;

  const handleConfirmReset = async () => {
    setResetting(true);
    try {
      await onResetWorkspace();
      setConfirmReset(false);
      setMenuOpen(false);
    } finally {
      setResetting(false);
    }
  };

  return (
    <header className="sticky top-0 z-30 border-b border-[#E4E4E7] bg-white/95 backdrop-blur">
      {isMock && (
        <div className="border-b border-amber-200 bg-amber-50 px-4 py-1.5 text-center text-xs font-medium text-[#B45309]">
          <span className="inline-flex items-center gap-1.5">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            <span>
              <strong>Mock mode active:</strong> Offline simulated responses enabled for local
              development. Production runs with Live Gemini API (MOCK_MODE=0).
            </span>
          </span>
        </div>
      )}

      <div className="mx-auto flex max-w-[1640px] flex-wrap items-center justify-between gap-2.5 px-4 py-2.5 lg:px-5 xl:px-6">
        {/* Left: Brand Wordmark + Live Gemini & 3-Tier DB Indicator */}
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#0F766E] text-white">
            <ShieldCheck className="h-4.5 w-4.5" />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-base font-bold tracking-tight text-[#18181B]">FinGuard AI</span>

            {health ? (
              <span
                className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-medium ${
                  isMock
                    ? 'border-amber-200 bg-amber-50 text-[#B45309]'
                    : 'border-emerald-200 bg-emerald-50 text-[#15803D]'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    isMock ? 'bg-[#B45309]' : 'bg-[#15803D]'
                  }`}
                />
                <span>{isMock ? 'Mock' : 'Live Gemini'}</span>
              </span>
            ) : (
              <span className="inline-flex items-center rounded-md border border-[#E4E4E7] bg-[#F4F4F5] px-2 py-0.5 text-[11px] font-medium text-[#52525B]">
                Connecting
              </span>
            )}

            <span
              title="Active 3-tier persistence backend"
              className="hidden items-center gap-1 rounded-md border border-[#E4E4E7] bg-[#FAFAFA] px-2 py-0.5 font-mono text-[11px] font-medium text-[#52525B] sm:inline-flex"
            >
              <Database className="h-3 w-3 text-[#0F766E]" />
              {dbBackendLabel}
            </span>
          </div>
        </div>

        {/* Center: Primary View Switch + Data Scope Switch */}
        <div className="order-3 flex w-full flex-wrap items-center justify-between gap-2 border-t border-[#E4E4E7] pt-2 md:order-none md:w-auto md:border-t-0 md:pt-0">
          {/* Primary View Switch */}
          <div
            role="tablist"
            aria-label="Primary workspace view"
            className="inline-flex rounded-lg border border-[#E4E4E7] bg-[#F4F4F5] p-0.5"
          >
            <div
              role="tab"
              tabIndex={0}
              aria-selected={activeView === 'triage'}
              onClick={() => onChangeView('triage')}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onChangeView('triage');
                }
              }}
              className={`fg-interactive cursor-pointer rounded-md px-3 py-1.5 text-xs font-medium select-none ${
                activeView === 'triage'
                  ? 'bg-white font-semibold text-[#0F766E] shadow-2xs ring-1 ring-[#E4E4E7]'
                  : 'text-[#52525B] hover:text-[#18181B]'
              }`}
            >
              Triage Desk
            </div>

            <div
              role="tab"
              tabIndex={0}
              aria-selected={activeView === 'studio'}
              onClick={() => onChangeView('studio')}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onChangeView('studio');
                }
              }}
              className={`fg-interactive inline-flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium select-none ${
                activeView === 'studio'
                  ? 'bg-white font-semibold text-[#0F766E] shadow-2xs ring-1 ring-[#E4E4E7]'
                  : 'text-[#52525B] hover:text-[#18181B]'
              }`}
            >
              <span>Data &amp; Evidence Studio</span>
              {customTotal > 0 && (
                <span className="rounded bg-[#F0FDFA] px-1.5 py-0.2 font-mono text-[10px] font-semibold text-[#0F766E]">
                  {customTotal}
                </span>
              )}
            </div>
          </div>

          {/* Data Scope Switch */}
          <div
            role="tablist"
            aria-label="Workspace data scope"
            className="inline-flex rounded-lg border border-[#E4E4E7] bg-[#F4F4F5] p-0.5"
          >
            {SCOPE_OPTIONS.map((opt) => {
              const active = dataScope === opt.id;
              return (
                <div
                  key={opt.id}
                  role="tab"
                  tabIndex={0}
                  aria-selected={active}
                  onClick={() => onChangeScope(opt.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onChangeScope(opt.id);
                    }
                  }}
                  className={`fg-interactive cursor-pointer rounded-md px-2.5 py-1.5 text-xs font-medium select-none ${
                    active
                      ? 'bg-white font-semibold text-[#18181B] shadow-2xs ring-1 ring-[#E4E4E7]'
                      : 'text-[#52525B] hover:text-[#18181B]'
                  }`}
                >
                  {opt.label}
                </div>
              );
            })}
          </div>
        </div>

        {/* Right: AI Pipeline + Raise Dispute + User Account Control */}
        <div className="flex items-center gap-2">
          {/* AI Model Pipeline compact indicator */}
          <div
            title={
              fallbackTriggered && fallbackReason
                ? fallbackReason
                : `Pipeline: ${fastModel} -> ${primaryModel} -> ${orchestratorModel}`
            }
            className="hidden items-center gap-1 rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] px-2.5 py-1.5 text-[11px] 2xl:flex"
          >
            <span
              className={`inline-flex items-center gap-1 font-mono font-medium ${
                hasTriageRun ? 'text-[#0F766E]' : 'text-[#52525B]'
              }`}
            >
              {hasTriageRun && <CheckCircle2 className="h-3 w-3 text-[#0F766E]" />}
              {formatModelShortName(fastModel)}
            </span>
            <ArrowRight className="h-3 w-3 text-[#A1A1AA]" />
            <span
              className={`inline-flex items-center gap-1 font-mono font-medium ${
                hasTriageRun ? 'text-[#0F766E]' : 'text-[#52525B]'
              }`}
            >
              {hasTriageRun && <CheckCircle2 className="h-3 w-3 text-[#0F766E]" />}
              {formatModelShortName(primaryModel)}
            </span>
            <ArrowRight className="h-3 w-3 text-[#A1A1AA]" />
            <span
              className={`inline-flex items-center gap-1 font-mono font-medium ${
                fallbackTriggered
                  ? 'text-[#B45309]'
                  : hasTriageRun
                    ? 'text-[#0F766E]'
                    : 'text-[#52525B]'
              }`}
            >
              {fallbackTriggered ? (
                <AlertTriangle className="h-3 w-3 text-[#B45309]" />
              ) : (
                hasTriageRun && <CheckCircle2 className="h-3 w-3 text-[#0F766E]" />
              )}
              {formatModelShortName(orchestratorModel)}
            </span>
          </div>

          <button
            type="button"
            onClick={onRaiseDispute}
            className="fg-interactive fg-btn-press inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#0F766E] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#115E59] focus:outline-none focus:ring-2 focus:ring-[#0F766E] focus:ring-offset-2"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Raise Dispute</span>
          </button>

          {/* User Account Popover */}
          <div ref={menuRef} className="relative">
            <button
              type="button"
              onClick={() => {
                setMenuOpen((prev) => !prev);
                setConfirmReset(false);
              }}
              aria-expanded={menuOpen}
              className="fg-interactive inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#E4E4E7] bg-white px-2.5 py-1.5 text-xs font-medium text-[#18181B] hover:bg-[#F4F4F5]"
            >
              <User className="h-3.5 w-3.5 text-[#0F766E]" />
              <span className="max-w-[120px] truncate">{user.display_name}</span>
              <ChevronDown className="h-3.5 w-3.5 text-[#71717A]" />
            </button>

            {menuOpen && (
              <div className="absolute right-0 mt-1.5 w-72 rounded-xl border border-[#E4E4E7] bg-white p-3.5 shadow-lg">
                <div className="border-b border-[#E4E4E7] pb-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-xs font-semibold text-[#18181B]">
                      {user.display_name}
                    </p>
                    <span className="rounded border border-[#99F6E4] bg-[#F0FDFA] px-1.5 py-0.5 text-[10px] font-semibold text-[#0F766E]">
                      {user.is_demo ? 'Demo Session' : user.organization || 'Analyst'}
                    </span>
                  </div>
                  <p className="mt-0.5 truncate font-mono text-[11px] text-[#52525B]">
                    {user.email}
                  </p>
                  <div className="mt-2 inline-flex items-center gap-1 text-[11px] text-[#15803D]">
                    <CheckCircle2 className="h-3 w-3 shrink-0" />
                    <span>
                      Privacy &amp; AI consent ({user.privacy_policy_version || 'v2'})
                    </span>
                  </div>
                </div>

                {workspaceStats && (
                  <div className="grid grid-cols-3 gap-1.5 border-b border-[#E4E4E7] py-2.5 text-center">
                    <div className="rounded-md bg-[#FAFAFA] px-2 py-1.5">
                      <p className="font-mono text-xs font-semibold text-[#18181B]">
                        {workspaceStats.custom_cases}
                      </p>
                      <p className="text-[10px] text-[#52525B]">My cases</p>
                    </div>
                    <div className="rounded-md bg-[#FAFAFA] px-2 py-1.5">
                      <p className="font-mono text-xs font-semibold text-[#18181B]">
                        {workspaceStats.custom_transactions}
                      </p>
                      <p className="text-[10px] text-[#52525B]">My txns</p>
                    </div>
                    <div className="rounded-md bg-[#FAFAFA] px-2 py-1.5">
                      <p className="font-mono text-xs font-semibold text-[#18181B]">
                        {workspaceStats.custom_evidences}
                      </p>
                      <p className="text-[10px] text-[#52525B]">My files</p>
                    </div>
                  </div>
                )}

                <div className="mt-2.5 space-y-1.5">
                  {!confirmReset ? (
                    <button
                      type="button"
                      onClick={() => setConfirmReset(true)}
                      className="fg-interactive flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-[#52525B] hover:bg-[#F4F4F5] hover:text-[#18181B]"
                    >
                      <RotateCcw className="h-3.5 w-3.5 text-[#71717A]" />
                      <span>Reset Workspace</span>
                    </button>
                  ) : (
                    <div className="rounded-lg border border-rose-200 bg-rose-50 p-2.5">
                      <p className="text-[11px] leading-snug text-[#BE123C]">
                        Delete all your custom transactions, evidence uploads, custom cases, and
                        triage runs?
                      </p>
                      <div className="mt-2 flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={resetting}
                          onClick={handleConfirmReset}
                          className="fg-interactive inline-flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-md bg-[#BE123C] px-2 py-1 text-[11px] font-semibold text-white hover:bg-rose-800 disabled:opacity-60"
                        >
                          {resetting && <Loader2 className="h-3 w-3 animate-spin" />}
                          <span>Confirm Reset</span>
                        </button>
                        <button
                          type="button"
                          disabled={resetting}
                          onClick={() => setConfirmReset(false)}
                          className="fg-interactive cursor-pointer rounded-md border border-[#E4E4E7] bg-white px-2 py-1 text-[11px] font-medium text-[#52525B] hover:bg-[#F4F4F5]"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      void onLogout();
                    }}
                    className="fg-interactive flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-[#BE123C] hover:bg-rose-50"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>Sign Out</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
