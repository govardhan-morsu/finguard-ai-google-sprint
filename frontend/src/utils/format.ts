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
  if (!isoString) return 'N/A';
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
      return 'bg-[#F0FDFA] text-[#0F766E] border-[#99F6E4]';
    case 'NEFT':
    case 'RTGS':
    case 'IMPS':
      return 'bg-[#F4F4F5] text-[#18181B] border-[#D4D4D8]';
    case 'CARD_ECOM':
      return 'bg-[#F4F4F5] text-[#3F3F46] border-[#E4E4E7]';
    case 'CARD_POS':
    default:
      return 'bg-[#FAFAFA] text-[#52525B] border-[#E4E4E7]';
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
        label: 'High risk',
        verdict: 'High risk: immediate analyst action required',
        badgeClass: 'bg-rose-50 text-[#BE123C] border-rose-200',
        accentColor: '#BE123C',
        bgSoftClass: 'bg-rose-50/50 border-rose-200',
      };
    case 'MEDIUM':
      return {
        label: 'Medium risk',
        verdict: 'Medium risk: analyst verification recommended',
        badgeClass: 'bg-amber-50 text-[#B45309] border-amber-200',
        accentColor: '#B45309',
        bgSoftClass: 'bg-amber-50/50 border-amber-200',
      };
    case 'LOW':
      return {
        label: 'Low risk',
        verdict: 'Low risk: verified legitimate activity',
        badgeClass: 'bg-emerald-50 text-[#15803D] border-emerald-200',
        accentColor: '#15803D',
        bgSoftClass: 'bg-emerald-50/50 border-emerald-200',
      };
    default:
      return {
        label: 'Pending triage',
        verdict: 'Awaiting Gemini AI triage',
        badgeClass: 'bg-[#F4F4F5] text-[#52525B] border-[#E4E4E7]',
        accentColor: '#71717A',
        bgSoftClass: 'bg-[#FAFAFA] border-[#E4E4E7]',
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
        title: 'Freeze card / block outbound',
        shortLabel: 'Freeze card',
        description: 'Temporarily block card or outbound transfers to prevent further loss.',
        tone: 'danger',
      };
    case 'initiate_chargeback':
      return {
        title: 'Initiate chargeback / UPI reversal',
        shortLabel: 'Chargeback / reversal',
        description: 'Raise a formal dispute recovery request with the acquiring bank or NPCI.',
        tone: 'warning',
      };
    case 'auto_resolve':
      return {
        title: 'Clear as false positive',
        shortLabel: 'Clear false positive',
        description: 'Close the alert as legitimate activity with zero customer disruption.',
        tone: 'success',
      };
    case 'escalate_to_analyst':
      return {
        title: 'Escalate to senior analyst',
        shortLabel: 'Escalate case',
        description: 'Assign to specialist fraud operations for manual investigation.',
        tone: 'warning',
      };
    case 'generate_case_brief':
      return {
        title: 'Generate auditor case brief',
        shortLabel: 'Auditor brief',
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
        label: 'Verified match',
        badgeClass: 'bg-emerald-50 text-[#15803D] border-emerald-200',
        cardBorderClass: 'border-emerald-200 bg-emerald-50/30',
      };
    case 'TAMPERED':
      return {
        label: 'Tampered document',
        badgeClass: 'bg-rose-50 text-[#BE123C] border-rose-200',
        cardBorderClass: 'border-rose-200 bg-rose-50/40',
      };
    case 'PHISHING_INDICATOR':
      return {
        label: 'Phishing / scam signal',
        badgeClass: 'bg-rose-50 text-[#BE123C] border-rose-200',
        cardBorderClass: 'border-rose-200 bg-rose-50/40',
      };
    case 'MISMATCH':
    default:
      return {
        label: 'Ledger mismatch',
        badgeClass: 'bg-amber-50 text-[#B45309] border-amber-200',
        cardBorderClass: 'border-amber-200 bg-amber-50/40',
      };
  }
}

export function formatModelShortName(modelId: string | null | undefined): string {
  if (!modelId) return 'N/A';
  const lower = modelId.toLowerCase();
  if (lower.includes('hydrogen')) return 'Hydrogen';
  if (lower.includes('helium')) return 'Helium';
  if (lower.includes('neon')) return 'Neon';
  return modelId;
}

export function formatLatency(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || Number.isNaN(ms)) return 'N/A';
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

export function formatFileSize(bytes: number | null | undefined): string {
  if (!bytes || Number.isNaN(bytes)) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function isPdfFilename(filename: string): boolean {
  return filename.toLowerCase().endsWith('.pdf');
}

export function isImageFilename(filename: string): boolean {
  const lower = filename.toLowerCase();
  return lower.endsWith('.png') || lower.endsWith('.jpg') || lower.endsWith('.jpeg');
}
