import type { EvidenceStatus, RiskBand, ToolName } from '../types';

const inrWholeFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

const inrDecimalFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatINR(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || Number.isNaN(amount)) {
    return '₹0';
  }
  const hasFraction = Math.abs(amount - Math.round(amount)) > 0.001;
  return hasFraction ? inrDecimalFormatter.format(amount) : inrWholeFormatter.format(amount);
}

export function hasAmountDiscrepancy(amountInr: number, claimedAmountInr: number): boolean {
  return Math.abs(amountInr - claimedAmountInr) > 0.01;
}

export function formatISTTimestamp(isoString: string | null | undefined, compact = false): string {
  if (!isoString) return '—';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return isoString;
  }

  const options: Intl.DateTimeFormatOptions = compact
    ? {
        timeZone: 'Asia/Kolkata',
        day: 'numeric',
        month: 'short',
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
      }
    : {
        timeZone: 'Asia/Kolkata',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
      };

  const formatted = new Intl.DateTimeFormat('en-IN', options)
    .format(date)
    .replace(/\bam\b/i, 'AM')
    .replace(/\bpm\b/i, 'PM');

  return `${formatted} IST`;
}

export function formatChannelLabel(channel: string): string {
  const normalized = (channel || '').toUpperCase();
  switch (normalized) {
    case 'CARD_POS':
      return 'Card POS';
    case 'CARD_ECOM':
      return 'Card E-com';
    case 'UPI':
      return 'UPI';
    case 'NEFT':
      return 'NEFT';
    case 'IMPS':
      return 'IMPS';
    case 'RTGS':
      return 'RTGS';
    default:
      return channel.replace(/_/g, ' ');
  }
}

export function getChannelBadgeClasses(channel: string): string {
  const normalized = (channel || '').toUpperCase();
  switch (normalized) {
    case 'UPI':
      return 'bg-violet-50 text-violet-700 border-violet-200';
    case 'NEFT':
    case 'RTGS':
    case 'IMPS':
      return 'bg-sky-50 text-sky-700 border-sky-200';
    case 'CARD_ECOM':
      return 'bg-indigo-50 text-indigo-700 border-indigo-200';
    case 'CARD_POS':
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200';
  }
}

export function getRiskBandMeta(band: RiskBand | null | undefined): {
  label: string;
  verdict: string;
  badgeClass: string;
  accentColor: string;
  bgSoftClass: string;
} {
  switch (band) {
    case 'HIGH':
      return {
        label: 'High Risk',
        verdict: 'High Risk — Immediate Analyst Action Required',
        badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
        accentColor: '#e11d48',
        bgSoftClass: 'bg-rose-50/70 border-rose-200',
      };
    case 'MEDIUM':
      return {
        label: 'Medium Risk',
        verdict: 'Medium Risk — Analyst Verification Recommended',
        badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
        accentColor: '#d97706',
        bgSoftClass: 'bg-amber-50/70 border-amber-200',
      };
    case 'LOW':
      return {
        label: 'Low Risk',
        verdict: 'Low Risk — Likely Legitimate Activity',
        badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
        accentColor: '#059669',
        bgSoftClass: 'bg-emerald-50/70 border-emerald-200',
      };
    default:
      return {
        label: 'Pending Triage',
        verdict: 'Awaiting Gemini AI Triage',
        badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
        accentColor: '#64748b',
        bgSoftClass: 'bg-slate-50 border-slate-200',
      };
  }
}

export function getToolDisplayMeta(toolName: ToolName | string): {
  title: string;
  shortLabel: string;
  description: string;
  tone: 'danger' | 'warning' | 'success' | 'info';
} {
  switch (toolName) {
    case 'freeze_card':
      return {
        title: 'Freeze Card / Block Outbound',
        shortLabel: 'Freeze Card',
        description: 'Temporarily block card or outbound transfers to stop further loss.',
        tone: 'danger',
      };
    case 'initiate_chargeback':
      return {
        title: 'Initiate Chargeback / UPI Reversal',
        shortLabel: 'Chargeback / Reversal',
        description: 'Raise a formal dispute recovery request with the acquiring bank or NPCI.',
        tone: 'warning',
      };
    case 'auto_resolve':
      return {
        title: 'Clear as False Positive',
        shortLabel: 'Clear False Positive',
        description: 'Close the alert as legitimate activity with no customer disruption.',
        tone: 'success',
      };
    case 'escalate_to_analyst':
      return {
        title: 'Escalate to Senior Analyst',
        shortLabel: 'Escalate Case',
        description: 'Assign to specialist fraud ops for manual investigation and verification.',
        tone: 'warning',
      };
    case 'generate_case_brief':
      return {
        title: 'Generate Auditor Case Brief',
        shortLabel: 'Auditor Brief',
        description: 'Compile an IST-stamped compliance brief citing ledger TXNs and policy rules.',
        tone: 'info',
      };
    default:
      return {
        title: toolName.replace(/_/g, ' '),
        shortLabel: toolName.replace(/_/g, ' '),
        description: 'Execute proposed triage workflow action.',
        tone: 'info',
      };
  }
}

export function getEvidenceStatusMeta(status: EvidenceStatus): {
  label: string;
  badgeClass: string;
  cardBorderClass: string;
} {
  switch (status) {
    case 'MATCH':
      return {
        label: 'Verified Match',
        badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
        cardBorderClass: 'border-emerald-200 bg-emerald-50/30',
      };
    case 'TAMPERED':
      return {
        label: 'Tampered Document',
        badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
        cardBorderClass: 'border-rose-200 bg-rose-50/40',
      };
    case 'PHISHING_INDICATOR':
      return {
        label: 'Phishing / Scam Signal',
        badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
        cardBorderClass: 'border-rose-200 bg-rose-50/40',
      };
    case 'MISMATCH':
    default:
      return {
        label: 'Ledger Mismatch',
        badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
        cardBorderClass: 'border-amber-200 bg-amber-50/40',
      };
  }
}

export function formatModelShortName(modelId: string | null | undefined): string {
  if (!modelId) return '—';
  const lower = modelId.toLowerCase();
  if (lower.includes('hydrogen')) return 'Hydrogen';
  if (lower.includes('helium')) return 'Helium';
  if (lower.includes('neon')) return 'Neon';
  return modelId;
}

export function formatLatency(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || Number.isNaN(ms)) return '—';
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

export function isPdfFilename(filename: string): boolean {
  return filename.toLowerCase().endsWith('.pdf');
}

export function isImageFilename(filename: string): boolean {
  const lower = filename.toLowerCase();
  return lower.endsWith('.png') || lower.endsWith('.jpg') || lower.endsWith('.jpeg');
}
