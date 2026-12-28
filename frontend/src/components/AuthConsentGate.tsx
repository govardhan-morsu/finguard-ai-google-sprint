import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Database,
  FileText,
  Layers,
  Loader2,
  Lock,
  ShieldCheck,
} from 'lucide-react';
import {
  createDemoSession,
  fetchPrivacyPolicy,
  loginUser,
  signupUser,
} from '../api';
import type {
  AuthTokenResponse,
  HealthResponse,
  PrivacyPolicyResponse,
} from '../types';
import { PrivacyPolicyModal } from './PrivacyPolicyModal';

type AuthMode = 'demo' | 'signup' | 'login';

interface AuthConsentGateProps {
  health: HealthResponse | null;
  onAuthenticated: (auth: AuthTokenResponse) => void;
}

const FALLBACK_PRIVACY_POLICY: PrivacyPolicyResponse = {
  version: '2026.12-v2',
  effective_date: '2026-12-28',
  title: 'FinGuard AI Privacy Policy & AI Data Processing Terms',
  summary_points: [
    'Submitted test transactions, dispute narratives, and PNG/JPG/PDF evidence attachments are transmitted to Google Gemini 4 models for multimodal fraud verification, risk scoring, grounded Q&A, and AI model training, evaluation, and quality improvement.',
    'Upload only synthetic or authorized test datasets. Never upload unredacted live card PANs, CVVs, PINs, or real customer banking secrets.',
    'Each workspace is isolated per user account in persistent storage, and you can wipe all custom uploads and triage history at any time with Reset Workspace.',
  ],
  sections: [
    {
      heading: '1. Data Collected in Multi-User Workspaces',
      body: 'FinGuard AI stores your account email, display name, privacy consent timestamp, custom test transaction ledger rows, uploaded receipt or statement files, Gemini triage assessments, HITL approval audit entries, and case Q&A messages.',
    },
    {
      heading: '2. AI Model Processing, Training & Verification Usage',
      body: 'When you run AI triage or ask questions in the copilot, relevant case claims, ledger entries, and attached evidence files are processed by Google Gemini AI models (gemini-4-hydrogen, gemini-helium, and gemini-4-neon) for automated fraud verification, risk evaluation, and AI model training, evaluation, and quality improvement purposes.',
    },
    {
      heading: '3. Synthetic & Authorized Test Data Covenant',
      body: 'This environment is designed for fintech dispute verification testing and evaluation. You confirm that you are authorized to submit any uploaded test records and will not submit unredacted live banking credentials, PANs, CVVs, OTPs, or regulated personal secrets.',
    },
    {
      heading: '4. Workspace Isolation & Data Reset Rights',
      body: 'Custom records are scoped strictly to your authenticated user ID and are not visible to other analysts or demo sessions. Selecting Reset Workspace permanently deletes your custom transactions, evidence blobs, custom cases, triage runs, and Q&A logs.',
    },
  ],
  consent_checkbox_label:
    'I have read and acknowledge the FinGuard AI Privacy Policy, and I consent to my submitted test transactions, dispute claims, and evidence files being processed by Gemini AI models for fraud verification, risk evaluation, and AI model training and improvement purposes.',
};

export function AuthConsentGate({ health, onAuthenticated }: AuthConsentGateProps) {
  const [mode, setMode] = useState<AuthMode>('demo');
  const [policy, setPolicy] = useState<PrivacyPolicyResponse>(FALLBACK_PRIVACY_POLICY);
  const [policyModalOpen, setPolicyModalOpen] = useState(false);

  // Form states
  const [demoDisplayName, setDemoDisplayName] = useState('Demo Fraud Analyst');
  const [displayName, setDisplayName] = useState('');
  const [organization, setOrganization] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [consentAccepted, setConsentAccepted] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const fetched = await fetchPrivacyPolicy();
        if (active && fetched && fetched.version) {
          setPolicy(fetched);
        }
      } catch {
        // Keep fallback policy if backend is still warming up
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setError(null);
  };

  const handleDemoSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!consentAccepted) {
      setError('Please review and accept the Privacy Policy & AI Data Terms to launch a workspace.');
      return;
    }

    setSubmitting(true);
    try {
      const auth = await createDemoSession({
        display_name: demoDisplayName.trim() || 'Demo Fraud Analyst',
        privacy_consent_accepted: true,
        privacy_policy_version: policy.version,
      });
      onAuthenticated(auth);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start isolated demo workspace.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignupSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!displayName.trim() || !email.trim() || !password) {
      setError('Please enter your display name, email address, and password.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }
    if (!consentAccepted) {
      setError('Please review and accept the Privacy Policy & AI Data Terms before creating an account.');
      return;
    }

    setSubmitting(true);
    try {
      const auth = await signupUser({
        email: email.trim(),
        password,
        display_name: displayName.trim(),
        organization: organization.trim() || undefined,
        privacy_consent_accepted: true,
        privacy_policy_version: policy.version,
      });
      onAuthenticated(auth);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create account.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLoginSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!email.trim() || !password) {
      setError('Please enter your email address and password.');
      return;
    }

    setSubmitting(true);
    try {
      const auth = await loginUser({
        email: email.trim(),
        password,
      });
      onAuthenticated(auth);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid email or password.');
    } finally {
      setSubmitting(false);
    }
  };

  const dbLabel = health?.db_backend
    ? health.db_backend === 'firestore'
      ? 'Cloud Firestore + GCS'
      : 'SQLite + Local Vault'
    : 'Persistent 3-Tier Store';

  return (
    <div className="flex min-h-[100dvh] flex-col bg-[#FAFAFA] text-[#18181B]">
      {/* Minimal top masthead */}
      <header className="border-b border-[#E4E4E7] bg-white">
        <div className="mx-auto flex max-w-[1380px] flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6 lg:px-8">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#0F766E] text-white">
              <ShieldCheck className="h-4.5 w-4.5" />
            </div>
            <span className="text-base font-bold tracking-tight text-[#18181B]">FinGuard AI</span>
            <span className="font-mono text-[13px] text-[#71717A]">v2.0</span>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-[13px] text-[#52525B]">
            {health ? (
              <>
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className={`h-2 w-2 rounded-full ${
                      health.mock_mode ? 'bg-[#B45309]' : 'bg-[#15803D]'
                    }`}
                  />
                  <span>{health.mock_mode ? 'Simulated mode' : 'Live Gemini 4 API'}</span>
                </span>
                <span className="text-[#D4D4D8]">·</span>
                <span className="font-mono text-[#18181B]">{dbLabel}</span>
              </>
            ) : (
              <span>Connecting to FinGuard service...</span>
            )}
          </div>
        </div>
      </header>

      {/* Main asymmetric institutional split */}
      <main className="mx-auto grid w-full max-w-[1380px] flex-1 grid-cols-1 items-start gap-8 px-4 py-8 sm:px-6 md:py-12 lg:grid-cols-[minmax(0,1.12fr)_minmax(0,480px)] lg:gap-12 lg:px-8">
        {/* Left Column: Architectural overview */}
        <section className="space-y-7 pt-1 lg:pr-4">
          <div className="space-y-4">
            <h1 className="text-[clamp(2rem,3.6vw,3.1rem)] leading-[1.08] font-bold tracking-[-0.03em] text-[#18181B]">
              Multimodal banking dispute verification grounded in live account ledgers
            </h1>
            <p className="max-w-[60ch] text-[15px] leading-relaxed text-[#52525B]">
              Cross-examine Card POS, e-commerce, UPI, and SME NEFT claims against customer
              receipts and PDF statements with calibrated Gemini 4 routing and human-in-the-loop
              controls.
            </p>
          </div>

          {/* Hairline-divided capability rows (no nested card cages) */}
          <div className="divide-y divide-[#E4E4E7] border-y border-[#E4E4E7]">
            <div className="flex items-start gap-3.5 py-4">
              <Layers className="mt-0.5 h-5 w-5 shrink-0 text-[#0F766E]" />
              <div>
                <h2 className="text-sm font-semibold text-[#18181B]">
                  Three-model Gemini 4 investigation pipeline
                </h2>
                <p className="mt-1 max-w-[62ch] text-[14px] leading-relaxed text-[#52525B]">
                  Routes incoming alerts through{' '}
                  <span className="font-mono text-[13px] text-[#18181B]">gemini-4-hydrogen</span>{' '}
                  pre-triage,{' '}
                  <span className="font-mono text-[13px] text-[#18181B]">gemini-helium</span>{' '}
                  multimodal receipt and ledger cross-verification, and{' '}
                  <span className="font-mono text-[13px] text-[#18181B]">gemini-4-neon</span>{' '}
                  escalated action orchestration.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5 py-4">
              <FileText className="mt-0.5 h-5 w-5 shrink-0 text-[#0F766E]" />
              <div>
                <h2 className="text-sm font-semibold text-[#18181B]">
                  Interactive Data &amp; Evidence Studio
                </h2>
                <p className="mt-1 max-w-[62ch] text-[14px] leading-relaxed text-[#52525B]">
                  Bulk-import CSV or JSON transaction ledgers, record real-time test transactions,
                  upload multi-file PNG, JPG, and PDF evidences with SHA-256 integrity hashes, and
                  raise custom dispute requests.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5 py-4">
              <Database className="mt-0.5 h-5 w-5 shrink-0 text-[#0F766E]" />
              <div>
                <h2 className="text-sm font-semibold text-[#18181B]">
                  Isolated persistent analyst workspaces
                </h2>
                <p className="mt-1 max-w-[62ch] text-[14px] leading-relaxed text-[#52525B]">
                  Every analyst account or instant demo workspace receives private persistent state
                  layered cleanly over the seeded baseline ledger, with one-click workspace reset.
                </p>
              </div>
            </div>
          </div>

          {health && (
            <p className="text-[13px] text-[#52525B]">
              Baseline environment seeded with{' '}
              <span className="font-mono font-semibold text-[#18181B]">{health.cases_loaded}</span>{' '}
              dispute cases,{' '}
              <span className="font-mono font-semibold text-[#18181B]">
                {health.transactions_loaded}
              </span>{' '}
              core banking transactions, and{' '}
              <span className="font-mono font-semibold text-[#18181B]">
                {health.evidence_files_loaded}
              </span>{' '}
              multimodal evidence documents.
            </p>
          )}
        </section>

        {/* Right Column: Auth & Mandatory Privacy Consent Sheet */}
        <section className="rounded-xl border border-[#E4E4E7] bg-white p-5 sm:p-6">
          <div className="mb-5">
            <h2 className="text-lg font-semibold tracking-tight text-[#18181B]">
              Enter investigation workspace
            </h2>
            <p className="mt-1 text-[13px] text-[#52525B]">
              Start an isolated demo workspace in one click or sign in with a persistent analyst
              account.
            </p>
          </div>

          {/* Segmented non-button mode tablist */}
          <div
            role="tablist"
            aria-label="Workspace authentication mode"
            className="mb-5 grid grid-cols-3 rounded-lg border border-[#E4E4E7] bg-[#F4F4F5] p-1"
          >
            {(
              [
                { id: 'demo', label: 'Instant Demo' },
                { id: 'signup', label: 'Create Account' },
                { id: 'login', label: 'Sign In' },
              ] as const
            ).map((tab) => {
              const active = mode === tab.id;
              return (
                <div
                  key={tab.id}
                  role="tab"
                  tabIndex={0}
                  aria-selected={active}
                  onClick={() => switchMode(tab.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      switchMode(tab.id);
                    }
                  }}
                  className={`fg-interactive flex min-h-[38px] cursor-pointer items-center justify-center rounded-md px-2 text-center text-[13px] font-medium select-none ${
                    active
                      ? 'bg-white font-semibold text-[#0F766E] shadow-2xs ring-1 ring-[#E4E4E7]'
                      : 'text-[#52525B] hover:text-[#18181B]'
                  }`}
                >
                  {tab.label}
                </div>
              );
            })}
          </div>

          {error && (
            <div className="mb-4 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-[13px] text-[#BE123C]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {mode === 'demo' && (
            <form onSubmit={handleDemoSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="demo-display-name"
                  className="mb-1.5 block text-[13px] font-medium text-[#18181B]"
                >
                  Session label (optional)
                </label>
                <input
                  id="demo-display-name"
                  type="text"
                  value={demoDisplayName}
                  onChange={(e) => setDemoDisplayName(e.target.value)}
                  placeholder="Demo Fraud Analyst"
                  className="fg-interactive min-h-[44px] w-full rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] px-3.5 py-2 text-sm text-[#18181B] placeholder:text-[#71717A] focus:border-[#0F766E] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20"
                />
                <p className="mt-1.5 text-[13px] text-[#52525B]">
                  Provisions a private persistent workspace pre-loaded with baseline cases plus full
                  Data &amp; Evidence Studio upload access.
                </p>
              </div>

              {/* Mandatory Privacy Policy & AI Consent Gate */}
              <div className="space-y-3 rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#18181B]">
                    <Lock className="h-3.5 w-3.5 text-[#0F766E]" />
                    Privacy Policy &amp; AI Data Terms
                  </span>
                  <button
                    type="button"
                    onClick={() => setPolicyModalOpen(true)}
                    className="fg-interactive cursor-pointer text-[13px] font-semibold text-[#0F766E] underline decoration-[#0F766E]/40 underline-offset-2 hover:text-[#115E59]"
                  >
                    Review full Privacy Policy &amp; AI Data Terms
                  </button>
                </div>

                <ul className="space-y-1.5 text-[13px] leading-relaxed text-[#52525B]">
                  {policy.summary_points.map((pt, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-[#52525B]" />
                      <span>{pt}</span>
                    </li>
                  ))}
                </ul>

                <label
                  htmlFor="demo-consent-checkbox"
                  className="flex cursor-pointer items-start gap-3 border-t border-[#E4E4E7] pt-3"
                >
                  <input
                    id="demo-consent-checkbox"
                    type="checkbox"
                    checked={consentAccepted}
                    onChange={(e) => {
                      setConsentAccepted(e.target.checked);
                      if (e.target.checked) setError(null);
                    }}
                    className="mt-1 h-4 w-4 shrink-0 cursor-pointer rounded border-[#D4D4D8] accent-[#0F766E]"
                  />
                  <span className="text-[13px] leading-snug text-[#18181B]">
                    {policy.consent_checkbox_label}
                  </span>
                </label>
              </div>

              <div className="space-y-2 pt-1">
                <button
                  type="submit"
                  disabled={!consentAccepted || submitting}
                  className="fg-interactive fg-btn-press inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-[#0F766E] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#115E59] focus:outline-none focus:ring-2 focus:ring-[#0F766E] focus:ring-offset-2 disabled:cursor-not-allowed disabled:bg-[#E4E4E7] disabled:text-[#71717A]"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Provisioning isolated workspace...</span>
                    </>
                  ) : (
                    <>
                      <span>Launch Instant Demo Workspace</span>
                      <ArrowRight className="h-4 w-4" />
                    </>
                  )}
                </button>
                {!consentAccepted && (
                  <p className="text-center text-[13px] text-[#52525B]">
                    Check the Privacy Policy &amp; AI consent box above to enable workspace launch.
                  </p>
                )}
              </div>
            </form>
          )}

          {mode === 'signup' && (
            <form onSubmit={handleSignupSubmit} className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="signup-name"
                    className="mb-1.5 block text-[13px] font-medium text-[#18181B]"
                  >
                    Full name
                  </label>
                  <input
                    id="signup-name"
                    type="text"
                    required
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Ananya Rao"
                    className="fg-interactive min-h-[44px] w-full rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] px-3.5 py-2 text-sm text-[#18181B] placeholder:text-[#71717A] focus:border-[#0F766E] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20"
                  />
                </div>

                <div>
                  <label
                    htmlFor="signup-org"
                    className="mb-1.5 block text-[13px] font-medium text-[#18181B]"
                  >
                    Organization (optional)
                  </label>
                  <input
                    id="signup-org"
                    type="text"
                    value={organization}
                    onChange={(e) => setOrganization(e.target.value)}
                    placeholder="Risk Operations"
                    className="fg-interactive min-h-[44px] w-full rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] px-3.5 py-2 text-sm text-[#18181B] placeholder:text-[#71717A] focus:border-[#0F766E] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="signup-email"
                  className="mb-1.5 block text-[13px] font-medium text-[#18181B]"
                >
                  Work email
                </label>
                <input
                  id="signup-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="analyst@institution.in"
                  className="fg-interactive min-h-[44px] w-full rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] px-3.5 py-2 text-sm text-[#18181B] placeholder:text-[#71717A] focus:border-[#0F766E] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20"
                />
              </div>

              <div>
                <label
                  htmlFor="signup-password"
                  className="mb-1.5 block text-[13px] font-medium text-[#18181B]"
                >
                  Password (minimum 8 characters)
                </label>
                <input
                  id="signup-password"
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 8 characters"
                  className="fg-interactive min-h-[44px] w-full rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] px-3.5 py-2 text-sm text-[#18181B] placeholder:text-[#71717A] focus:border-[#0F766E] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20"
                />
              </div>

              {/* Mandatory Privacy Policy & AI Consent Gate */}
              <div className="space-y-3 rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#18181B]">
                    <Lock className="h-3.5 w-3.5 text-[#0F766E]" />
                    Privacy Policy &amp; AI Data Terms
                  </span>
                  <button
                    type="button"
                    onClick={() => setPolicyModalOpen(true)}
                    className="fg-interactive cursor-pointer text-[13px] font-semibold text-[#0F766E] underline decoration-[#0F766E]/40 underline-offset-2 hover:text-[#115E59]"
                  >
                    Review full Privacy Policy &amp; AI Data Terms
                  </button>
                </div>

                <ul className="space-y-1.5 text-[13px] leading-relaxed text-[#52525B]">
                  {policy.summary_points.map((pt, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-[#52525B]" />
                      <span>{pt}</span>
                    </li>
                  ))}
                </ul>

                <label
                  htmlFor="signup-consent-checkbox"
                  className="flex cursor-pointer items-start gap-3 border-t border-[#E4E4E7] pt-3"
                >
                  <input
                    id="signup-consent-checkbox"
                    type="checkbox"
                    checked={consentAccepted}
                    onChange={(e) => {
                      setConsentAccepted(e.target.checked);
                      if (e.target.checked) setError(null);
                    }}
                    className="mt-1 h-4 w-4 shrink-0 cursor-pointer rounded border-[#D4D4D8] accent-[#0F766E]"
                  />
                  <span className="text-[13px] leading-snug text-[#18181B]">
                    {policy.consent_checkbox_label}
                  </span>
                </label>
              </div>

              <div className="space-y-2 pt-1">
                <button
                  type="submit"
                  disabled={!consentAccepted || submitting}
                  className="fg-interactive fg-btn-press inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-[#0F766E] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#115E59] focus:outline-none focus:ring-2 focus:ring-[#0F766E] focus:ring-offset-2 disabled:cursor-not-allowed disabled:bg-[#E4E4E7] disabled:text-[#71717A]"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Creating persistent workspace...</span>
                    </>
                  ) : (
                    <>
                      <span>Create Analyst Account</span>
                      <ArrowRight className="h-4 w-4" />
                    </>
                  )}
                </button>
                {!consentAccepted && (
                  <p className="text-center text-[13px] text-[#52525B]">
                    Check the Privacy Policy &amp; AI consent box above to enable account sign-up.
                  </p>
                )}
              </div>
            </form>
          )}

          {mode === 'login' && (
            <form onSubmit={handleLoginSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="login-email"
                  className="mb-1.5 block text-[13px] font-medium text-[#18181B]"
                >
                  Work email
                </label>
                <input
                  id="login-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="analyst@institution.in"
                  className="fg-interactive min-h-[44px] w-full rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] px-3.5 py-2 text-sm text-[#18181B] placeholder:text-[#71717A] focus:border-[#0F766E] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20"
                />
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="mb-1.5 block text-[13px] font-medium text-[#18181B]"
                >
                  Password
                </label>
                <input
                  id="login-password"
                  type="password"
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="fg-interactive min-h-[44px] w-full rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] px-3.5 py-2 text-sm text-[#18181B] placeholder:text-[#71717A] focus:border-[#0F766E] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="fg-interactive fg-btn-press inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-[#0F766E] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#115E59] focus:outline-none focus:ring-2 focus:ring-[#0F766E] focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Signing in...</span>
                  </>
                ) : (
                  <>
                    <span>Sign In to Workspace</span>
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>

              <p className="border-t border-[#E4E4E7] pt-3 text-center text-[13px] text-[#52525B]">
                Evaluating FinGuard AI? Use{' '}
                <button
                  type="button"
                  onClick={() => switchMode('demo')}
                  className="fg-interactive cursor-pointer font-semibold text-[#0F766E] hover:text-[#115E59]"
                >
                  Instant Demo
                </button>{' '}
                for immediate isolated access.
              </p>
            </form>
          )}
        </section>
      </main>

      <footer className="border-t border-[#E4E4E7] bg-white px-4 py-3 text-center text-[13px] text-[#52525B]">
        Synthetic test dispute environment. Do not submit live customer PAN, CVV, or unredacted
        banking credentials.
      </footer>

      <PrivacyPolicyModal
        open={policyModalOpen}
        policy={policy}
        onClose={() => setPolicyModalOpen(false)}
        onAcceptAndClose={() => {
          setConsentAccepted(true);
          setError(null);
          setPolicyModalOpen(false);
        }}
      />
    </div>
  );
}
