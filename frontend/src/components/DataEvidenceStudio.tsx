import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowDownRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  Eye,
  FileImage,
  FileSpreadsheet,
  FileText,
  Loader2,
  Plus,
  Search,
  Sparkles,
  UploadCloud,
  X,
} from 'lucide-react';
import {
  createDisputeCase,
  createTransaction,
  fetchEvidences,
  fetchTransactions,
  uploadEvidenceFiles,
  uploadTransactionsFile,
  withAuthToken,
} from '../api';
import type {
  CaseSummary,
  DataScope,
  EvidenceItem,
  Transaction,
  TransactionUploadResponse,
} from '../types';
import {
  formatChannelLabel,
  formatFileSize,
  formatINR,
  formatISTTimestamp,
  getChannelBadgeClasses,
  hasAmountDiscrepancy,
  isImageFilename,
  isPdfFilename,
} from '../utils/format';

interface DataEvidenceStudioProps {
  dataScope: DataScope;
  focusComposerSignal: number;
  onCaseCreated: (created: CaseSummary) => Promise<void>;
  onWorkspaceDataMutated: () => Promise<void>;
}

const CHANNEL_FILTERS = [
  { id: 'all', label: 'All channels' },
  { id: 'CARD_POS', label: 'Card POS' },
  { id: 'CARD_ECOM', label: 'Card E-com' },
  { id: 'UPI', label: 'UPI' },
  { id: 'NEFT', label: 'NEFT' },
];

const DOC_TYPES = [
  'Receipt / Invoice',
  'Bank Statement',
  'UPI Screenshot',
  'Travel Itinerary',
  'Merchant Correspondence',
];

const ALLOWED_EVIDENCE_EXTS = ['.png', '.jpg', '.jpeg', '.pdf'];
const MAX_EVIDENCE_BYTES = 10 * 1024 * 1024;

const POLICY_CROSS_CHECKS = [
  {
    rule: 'RULE-EVID-01',
    title: 'Receipt total vs posted debit',
    detail: 'Flags altered customer invoices where claimed receipt amount contradicts the core banking ledger.',
  },
  {
    rule: 'RULE-EVID-02',
    title: 'Merchant & MCC consistency',
    detail: 'Verifies merchant name, city, and MCC category between uploaded documents and posted transactions.',
  },
  {
    rule: 'RULE-VEL-01',
    title: 'Rapid velocity burst',
    detail: 'Detects multiple high-frequency debits within minutes on the same account (link via related TXNs).',
  },
  {
    rule: 'RULE-GEO-01',
    title: 'Device & location anomaly',
    detail: 'Identifies unrecognized device IDs (such as DEV-UNK-*) paired with out-of-city IP geolocation.',
  },
  {
    rule: 'RULE-UPI-01',
    title: 'UPI collect phishing signal',
    detail: 'Screens UPI screenshots and narratives for social-engineering collect requests and mule payees.',
  },
  {
    rule: 'RULE-FP-01',
    title: 'Verified travel false positive',
    detail: 'Clears legitimate corporate or recurring merchant charges when device and itinerary align.',
  },
];

export function DataEvidenceStudio({
  dataScope,
  focusComposerSignal,
  onCaseCreated,
  onWorkspaceDataMutated,
}: DataEvidenceStudioProps) {
  const composerRef = useRef<HTMLDivElement | null>(null);
  const csvInputRef = useRef<HTMLInputElement | null>(null);
  const vaultInputRef = useRef<HTMLInputElement | null>(null);

  const [guideExpanded, setGuideExpanded] = useState(true);
  const [seedingPreset, setSeedingPreset] = useState<string | null>(null);
  const [presetBanner, setPresetBanner] = useState<string | null>(null);

  // Ledger state
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [totalMatchingTxns, setTotalMatchingTxns] = useState(0);
  const [txnsLoading, setTxnsLoading] = useState(true);
  const [ledgerSearch, setLedgerSearch] = useState('');
  const [ledgerChannel, setLedgerChannel] = useState('all');

  // Bulk CSV/JSON upload state
  const [csvDragActive, setCsvDragActive] = useState(false);
  const [csvUploading, setCsvUploading] = useState(false);
  const [csvResult, setCsvResult] = useState<TransactionUploadResponse | null>(null);
  const [csvError, setCsvError] = useState<string | null>(null);

  // Single live transaction entry form
  const [rtAccountId, setRtAccountId] = useState('ACC-USR-501');
  const [rtAccountHolder, setRtAccountHolder] = useState('Kavya Nair');
  const [rtSegment, setRtSegment] = useState('Retail');
  const [rtChannel, setRtChannel] = useState('CARD_POS');
  const [rtAmount, setRtAmount] = useState('');
  const [rtMerchant, setRtMerchant] = useState('');
  const [rtMcc, setRtMcc] = useState('5812');
  const [rtCity, setRtCity] = useState('Hyderabad');
  const [rtDevice, setRtDevice] = useState('DEV-KN-101');
  const [rtStatus, setRtStatus] = useState('SETTLED');
  const [rtSubmitting, setRtSubmitting] = useState(false);
  const [rtFeedback, setRtFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Evidence Vault state
  const [evidences, setEvidences] = useState<EvidenceItem[]>([]);
  const [evidencesLoading, setEvidencesLoading] = useState(true);
  const [vaultDragActive, setVaultDragActive] = useState(false);
  const [vaultDocType, setVaultDocType] = useState(DOC_TYPES[0]);
  const [vaultNotes, setVaultNotes] = useState('');
  const [vaultUploading, setVaultUploading] = useState(false);
  const [vaultFeedback, setVaultFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null,
  );
  const [previewEvidence, setPreviewEvidence] = useState<EvidenceItem | null>(null);

  // Dispute Composer state
  const [primaryTxnId, setPrimaryTxnId] = useState('');
  const [relatedTxnIds, setRelatedTxnIds] = useState<string[]>([]);
  const [selectedEvidenceFiles, setSelectedEvidenceFiles] = useState<string[]>([]);
  const [disputeTitle, setDisputeTitle] = useState('');
  const [claimedAmount, setClaimedAmount] = useState('');
  const [customerClaim, setCustomerClaim] = useState('');
  const [composerSubmitting, setComposerSubmitting] = useState(false);
  const [composerError, setComposerError] = useState<string | null>(null);

  const loadTransactions = useCallback(async () => {
    setTxnsLoading(true);
    try {
      const res = await fetchTransactions({
        scope: dataScope,
        channel: ledgerChannel,
        search: ledgerSearch.trim() || undefined,
        limit: 100,
      });
      setTransactions(res.transactions);
      setTotalMatchingTxns(res.total_matching);
      setPrimaryTxnId((prev) => {
        if (prev && res.transactions.some((t) => t.txn_id === prev)) return prev;
        return res.transactions[0]?.txn_id || '';
      });
    } catch {
      // Handled via global error or empty state
    } finally {
      setTxnsLoading(false);
    }
  }, [dataScope, ledgerChannel, ledgerSearch]);

  const loadEvidences = useCallback(async () => {
    setEvidencesLoading(true);
    try {
      const res = await fetchEvidences(dataScope);
      setEvidences(res.evidences);
    } catch {
      // Handled gracefully
    } finally {
      setEvidencesLoading(false);
    }
  }, [dataScope]);

  useEffect(() => {
    void loadTransactions();
  }, [loadTransactions]);

  useEffect(() => {
    void loadEvidences();
  }, [loadEvidences]);

  useEffect(() => {
    if (focusComposerSignal > 0 && composerRef.current) {
      composerRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [focusComposerSignal]);

  useEffect(() => {
    if (!previewEvidence) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPreviewEvidence(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [previewEvidence]);

  const selectedPrimaryTxn = useMemo(
    () => transactions.find((t) => t.txn_id === primaryTxnId) || null,
    [transactions, primaryTxnId],
  );

  const sameAccountTransactions = useMemo(() => {
    if (!selectedPrimaryTxn) return [];
    return transactions
      .filter(
        (t) =>
          t.account_id === selectedPrimaryTxn.account_id &&
          t.txn_id !== selectedPrimaryTxn.txn_id,
      )
      .slice(0, 12);
  }, [transactions, selectedPrimaryTxn]);

  const selectPrimaryForDispute = (txn: Transaction, scroll = true) => {
    setPrimaryTxnId(txn.txn_id);
    setRelatedTxnIds([]);
    setClaimedAmount(String(txn.amount_inr));
    if (!disputeTitle.trim()) {
      setDisputeTitle(`Disputed ${formatChannelLabel(txn.channel)} debit at ${txn.merchant_name}`);
    }
    setComposerError(null);
    if (scroll && composerRef.current) {
      composerRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const toggleRelatedTxn = (txnId: string) => {
    setRelatedTxnIds((prev) =>
      prev.includes(txnId) ? prev.filter((id) => id !== txnId) : [...prev, txnId],
    );
  };

  const toggleEvidenceSelection = (filename: string) => {
    setSelectedEvidenceFiles((prev) =>
      prev.includes(filename) ? prev.filter((f) => f !== filename) : [...prev, filename],
    );
  };

  // 1-Click Live Test Scenario Presets
  const handleSeedScenario = async (
    scenarioId: 'altered_invoice' | 'upi_burst' | 'corporate_hotel',
  ) => {
    if (seedingPreset) return;
    setSeedingPreset(scenarioId);
    setPresetBanner(null);
    setComposerError(null);

    try {
      const nowMs = Date.now();
      if (scenarioId === 'altered_invoice') {
        const created = await createTransaction({
          account_id: 'ACC-USR-401',
          account_holder: 'Meera Krishnan',
          segment: 'Retail',
          timestamp_ist: new Date(nowMs - 45 * 60_000).toISOString(),
          amount_inr: 4850,
          channel: 'CARD_POS',
          merchant_name: 'Deccan Bistro Jubilee Hills',
          mcc: '5812',
          mcc_category: 'Eating Places & Restaurants',
          city: 'Hyderabad',
          device_id: 'DEV-MK-104',
          ip_geo: 'Hyderabad, IN',
          status: 'SETTLED',
        });
        await Promise.all([loadTransactions(), onWorkspaceDataMutated()]);
        setPrimaryTxnId(created.txn_id);
        setRelatedTxnIds([]);
        setClaimedAmount('485');
        setDisputeTitle('Altered restaurant bill amount - Deccan Bistro');
        setCustomerClaim(
          'Customer dined at Deccan Bistro and holds a printed receipt for INR 485, but the card ledger posted INR 4,850 (suspected trailing zero inflation).',
        );
        setPresetBanner(
          `Inserted ledger transaction ${created.txn_id} (INR 4,850) and pre-filled the Dispute Composer below.`,
        );
      } else if (scenarioId === 'upi_burst') {
        const t1 = await createTransaction({
          account_id: 'ACC-USR-402',
          account_holder: 'Rohan Deshmukh',
          segment: 'Retail',
          timestamp_ist: new Date(nowMs - 6 * 60_000).toISOString(),
          amount_inr: 24500,
          channel: 'UPI',
          merchant_name: 'QuickPay Collect Desk 01',
          mcc: '4829',
          mcc_category: 'Money Transfer',
          city: 'Kota',
          device_id: 'DEV-UNK-882',
          ip_geo: 'Kota, RJ',
          status: 'SETTLED',
        });
        const t2 = await createTransaction({
          account_id: 'ACC-USR-402',
          account_holder: 'Rohan Deshmukh',
          segment: 'Retail',
          timestamp_ist: new Date(nowMs - 4 * 60_000).toISOString(),
          amount_inr: 24900,
          channel: 'UPI',
          merchant_name: 'QuickPay Collect Desk 02',
          mcc: '4829',
          mcc_category: 'Money Transfer',
          city: 'Kota',
          device_id: 'DEV-UNK-882',
          ip_geo: 'Kota, RJ',
          status: 'SETTLED',
        });
        const t3 = await createTransaction({
          account_id: 'ACC-USR-402',
          account_holder: 'Rohan Deshmukh',
          segment: 'Retail',
          timestamp_ist: new Date(nowMs - 2 * 60_000).toISOString(),
          amount_inr: 24800,
          channel: 'UPI',
          merchant_name: 'QuickPay Collect Desk 03',
          mcc: '4829',
          mcc_category: 'Money Transfer',
          city: 'Kota',
          device_id: 'DEV-UNK-882',
          ip_geo: 'Kota, RJ',
          status: 'SETTLED',
        });
        await Promise.all([loadTransactions(), onWorkspaceDataMutated()]);
        setPrimaryTxnId(t3.txn_id);
        setRelatedTxnIds([t2.txn_id, t1.txn_id]);
        setClaimedAmount('74200');
        setDisputeTitle('Rapid 3-txn UPI collect burst from unrecognized device');
        setCustomerClaim(
          'Account holder received a fake courier refund call and approved a UPI collect prompt, triggering three rapid transfers totaling INR 74,200 within four minutes from an unknown device in Kota.',
        );
        setPresetBanner(
          `Inserted 3 rapid UPI burst transactions (${t1.txn_id}, ${t2.txn_id}, ${t3.txn_id}) and linked them in the Dispute Composer.`,
        );
      } else {
        const created = await createTransaction({
          account_id: 'ACC-USR-403',
          account_holder: 'Aarav Tech Solutions Pvt Ltd',
          segment: 'SME',
          timestamp_ist: new Date(nowMs - 120 * 60_000).toISOString(),
          amount_inr: 18400,
          channel: 'CARD_POS',
          merchant_name: 'Taj Deccan Hyderabad',
          mcc: '7011',
          mcc_category: 'Lodging & Hotels',
          city: 'Hyderabad',
          device_id: 'DEV-ATS-CORP-01',
          ip_geo: 'Hyderabad, IN',
          status: 'SETTLED',
        });
        await Promise.all([loadTransactions(), onWorkspaceDataMutated()]);
        setPrimaryTxnId(created.txn_id);
        setRelatedTxnIds([]);
        setClaimedAmount('18400');
        setDisputeTitle('Corporate travel hotel checkout verification - Taj Deccan');
        setCustomerClaim(
          'Automated corporate card alert triggered on INR 18,400 hotel checkout. Employee confirmed authorized business stay in Hyderabad on registered corporate device.',
        );
        setPresetBanner(
          `Inserted corporate hotel transaction ${created.txn_id} (INR 18,400) for low-risk false-positive testing.`,
        );
      }

      if (composerRef.current) {
        composerRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    } catch (err) {
      setComposerError(err instanceof Error ? err.message : 'Unable to seed test scenario.');
    } finally {
      setSeedingPreset(null);
    }
  };

  // Bulk CSV / JSON file upload handler
  const handleBulkLedgerUpload = async (candidate: File | null) => {
    if (!candidate) return;
    setCsvError(null);
    setCsvResult(null);

    const lower = candidate.name.toLowerCase();
    if (!lower.endsWith('.csv') && !lower.endsWith('.json')) {
      setCsvError('Unsupported file type. Upload a .csv or .json transaction file.');
      return;
    }

    setCsvUploading(true);
    try {
      const res = await uploadTransactionsFile(candidate);
      setCsvResult(res);
      await Promise.all([loadTransactions(), onWorkspaceDataMutated()]);
      if (res.transactions.length > 0) {
        selectPrimaryForDispute(res.transactions[0], false);
      }
    } catch (err) {
      setCsvError(err instanceof Error ? err.message : 'Bulk ledger import failed.');
    } finally {
      setCsvUploading(false);
      if (csvInputRef.current) csvInputRef.current.value = '';
    }
  };

  const handleCsvDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setCsvDragActive(false);
    const dropped = e.dataTransfer.files?.[0] ?? null;
    void handleBulkLedgerUpload(dropped);
  };

  // Real-time single transaction submit
  const handleCreateTransaction = async (e: FormEvent) => {
    e.preventDefault();
    setRtFeedback(null);

    const parsedAmount = Number(rtAmount);
    if (!rtAccountId.trim() || !rtAccountHolder.trim() || !rtMerchant.trim()) {
      setRtFeedback({
        type: 'err',
        text: 'Account ID, account holder, and merchant name are required.',
      });
      return;
    }
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setRtFeedback({ type: 'err', text: 'Amount must be a positive INR value.' });
      return;
    }

    setRtSubmitting(true);
    try {
      const created = await createTransaction({
        account_id: rtAccountId.trim(),
        account_holder: rtAccountHolder.trim(),
        segment: rtSegment,
        channel: rtChannel,
        amount_inr: parsedAmount,
        merchant_name: rtMerchant.trim(),
        mcc: rtMcc.trim() || '5999',
        city: rtCity.trim() || 'Hyderabad',
        device_id: rtDevice.trim() || undefined,
        status: rtStatus,
      });
      setRtAmount('');
      setRtMerchant('');
      setRtFeedback({
        type: 'ok',
        text: `Recorded ${created.txn_id} (${formatINR(created.amount_inr)}) in live ledger.`,
      });
      await Promise.all([loadTransactions(), onWorkspaceDataMutated()]);
      selectPrimaryForDispute(created, false);
    } catch (err) {
      setRtFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to record transaction.',
      });
    } finally {
      setRtSubmitting(false);
    }
  };

  // Multi-file Evidence Vault upload
  const handleVaultFiles = async (fileList: FileList | File[] | null) => {
    if (!fileList || fileList.length === 0) return;
    setVaultFeedback(null);

    const files = Array.from(fileList);
    for (const f of files) {
      const lower = f.name.toLowerCase();
      if (!ALLOWED_EVIDENCE_EXTS.some((ext) => lower.endsWith(ext))) {
        setVaultFeedback({
          type: 'err',
          text: `Unsupported file "${f.name}". Allowed formats: PNG, JPG, JPEG, PDF.`,
        });
        return;
      }
      if (f.size === 0 || f.size > MAX_EVIDENCE_BYTES) {
        setVaultFeedback({
          type: 'err',
          text: `File "${f.name}" must be non-empty and under 10 MB.`,
        });
        return;
      }
    }

    setVaultUploading(true);
    try {
      const res = await uploadEvidenceFiles({
        files,
        doc_type: vaultDocType,
        notes: vaultNotes.trim(),
      });
      setVaultNotes('');
      const uploadedNames = res.evidences.map((ev) => ev.filename);
      setSelectedEvidenceFiles((prev) => Array.from(new Set([...prev, ...uploadedNames])));
      setVaultFeedback({
        type: 'ok',
        text: `Uploaded ${res.uploaded_count} evidence ${res.uploaded_count === 1 ? 'file' : 'files'} and attached to composer.`,
      });
      await Promise.all([loadEvidences(), onWorkspaceDataMutated()]);
    } catch (err) {
      setVaultFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to upload evidence files.',
      });
    } finally {
      setVaultUploading(false);
      if (vaultInputRef.current) vaultInputRef.current.value = '';
    }
  };

  const handleVaultDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setVaultDragActive(false);
    void handleVaultFiles(e.dataTransfer.files);
  };

  // Submit new Dispute Case
  const handleCreateDispute = async (e: FormEvent) => {
    e.preventDefault();
    setComposerError(null);

    if (!primaryTxnId) {
      setComposerError('Select a primary transaction from the ledger first.');
      return;
    }
    if (!disputeTitle.trim() || !customerClaim.trim()) {
      setComposerError('Provide both a dispute title and the customer claim narrative.');
      return;
    }

    let parsedClaimed: number | undefined;
    if (claimedAmount.trim() !== '') {
      parsedClaimed = Number(claimedAmount);
      if (!Number.isFinite(parsedClaimed) || parsedClaimed <= 0) {
        setComposerError('Claimed amount must be a positive INR number.');
        return;
      }
    }

    setComposerSubmitting(true);
    try {
      const created = await createDisputeCase({
        title: disputeTitle.trim(),
        primary_txn_id: primaryTxnId,
        related_txn_ids: relatedTxnIds,
        claimed_amount_inr: parsedClaimed,
        customer_claim: customerClaim.trim(),
        evidence_filenames: selectedEvidenceFiles,
      });
      await onCaseCreated(created);
    } catch (err) {
      setComposerError(err instanceof Error ? err.message : 'Failed to create dispute case.');
    } finally {
      setComposerSubmitting(false);
    }
  };

  const parsedClaimedPreview =
    claimedAmount.trim() !== '' && Number.isFinite(Number(claimedAmount))
      ? Number(claimedAmount)
      : selectedPrimaryTxn?.amount_inr ?? 0;

  const composerHasDiscrepancy =
    selectedPrimaryTxn !== null &&
    hasAmountDiscrepancy(selectedPrimaryTxn.amount_inr, parsedClaimedPreview);

  return (
    <div className="mx-auto w-full max-w-[1640px] space-y-6 px-4 py-5 lg:px-5 xl:px-6">
      {/* Studio Intro Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E4E4E7] pb-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#18181B]">
            Data &amp; Evidence Studio
          </h1>
          <p className="mt-1 max-w-[72ch] text-sm text-[#52525B]">
            Prepare synthetic test transactions, upload multimodal receipts or PDF bank statements,
            and raise ledger-linked dispute cases for live Gemini 4 verification.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href={withAuthToken('/api/transactions/templates/csv')}
            download
            className="fg-interactive fg-btn-press inline-flex items-center gap-1.5 rounded-lg border border-[#E4E4E7] bg-white px-3 py-2 text-xs font-semibold text-[#18181B] hover:bg-[#F4F4F5]"
          >
            <Download className="h-3.5 w-3.5 text-[#0F766E]" />
            <span>Download CSV Template</span>
          </a>
          <a
            href={withAuthToken('/api/transactions/templates/json')}
            download
            className="fg-interactive fg-btn-press inline-flex items-center gap-1.5 rounded-lg border border-[#E4E4E7] bg-white px-3 py-2 text-xs font-semibold text-[#18181B] hover:bg-[#F4F4F5]"
          >
            <Download className="h-3.5 w-3.5 text-[#0F766E]" />
            <span>Download JSON Template</span>
          </a>
        </div>
      </div>

      {presetBanner && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-[#99F6E4] bg-[#F0FDFA] px-4 py-2.5 text-xs font-medium text-[#0F766E]">
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{presetBanner}</span>
          </span>
          <button
            type="button"
            onClick={() => setPresetBanner(null)}
            aria-label="Dismiss notification"
            className="cursor-pointer rounded p-1 hover:bg-[#CCFBF1]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* SECTION 1: How to Prepare Test Transactions & Evidences */}
      <section className="rounded-xl border border-[#E4E4E7] bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E4E4E7] px-5 py-3.5">
          <div>
            <h2 className="text-sm font-semibold text-[#18181B]">
              1. How to prepare test transactions &amp; evidences
            </h2>
            <p className="text-xs text-[#52525B]">
              Schema specification, Gemini cross-check rules, and one-click live scenario seeders
            </p>
          </div>
          <button
            type="button"
            onClick={() => setGuideExpanded((prev) => !prev)}
            className="fg-interactive inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] px-2.5 py-1.5 text-xs font-medium text-[#52525B] hover:text-[#18181B]"
          >
            <span>{guideExpanded ? 'Collapse guide' : 'Expand guide'}</span>
            {guideExpanded ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>
        </div>

        {guideExpanded && (
          <div className="grid grid-cols-1 divide-y divide-[#E4E4E7] lg:grid-cols-12 lg:divide-x lg:divide-y-0">
            {/* Schema Columns Spec */}
            <div className="space-y-3 p-5 lg:col-span-5">
              <h3 className="text-xs font-semibold text-[#18181B]">
                Transaction CSV / JSON schema columns
              </h3>
              <p className="text-xs leading-relaxed text-[#52525B]">
                Bulk imports accept up to 500 rows per file. Required columns are validated per row;
                optional fields auto-populate sensible IST defaults when omitted.
              </p>

              <div className="overflow-x-auto rounded-lg border border-[#E4E4E7]">
                <table className="w-full divide-y divide-[#E4E4E7] text-left text-xs">
                  <thead className="bg-[#F4F4F5] text-[#52525B]">
                    <tr>
                      <th className="px-2.5 py-2 font-medium">Column</th>
                      <th className="px-2.5 py-2 font-medium">Status</th>
                      <th className="px-2.5 py-2 font-medium">Example / Notes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E4E4E7] bg-white">
                    {[
                      ['account_id', 'Required', 'ACC-1001 or ACC-USR-401'],
                      ['account_holder', 'Required', 'Meera Krishnan'],
                      ['amount_inr', 'Required', '4850.00 (posted INR debit)'],
                      ['channel', 'Required', 'CARD_POS, CARD_ECOM, UPI, NEFT'],
                      ['merchant_name', 'Required', 'Deccan Bistro Pvt Ltd'],
                      ['mcc', 'Optional', '5812 (Restaurants), 7011 (Hotels)'],
                      ['city / device_id', 'Optional', 'Hyderabad · DEV-UNK-882'],
                      ['timestamp_ist', 'Optional', 'ISO-8601 IST timestamp'],
                    ].map(([col, req, ex]) => (
                      <tr key={col}>
                        <td className="px-2.5 py-1.5 font-mono text-[11px] font-medium text-[#18181B]">
                          {col}
                        </td>
                        <td className="px-2.5 py-1.5 text-[11px]">
                          <span
                            className={
                              req === 'Required'
                                ? 'font-semibold text-[#0F766E]'
                                : 'text-[#71717A]'
                            }
                          >
                            {req}
                          </span>
                        </td>
                        <td className="px-2.5 py-1.5 font-mono text-[11px] text-[#52525B]">{ex}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Policy Cross-Checks */}
            <div className="space-y-3 p-5 lg:col-span-4">
              <h3 className="text-xs font-semibold text-[#18181B]">
                How Gemini cross-verifies ledger vs evidence
              </h3>
              <div className="divide-y divide-[#E4E4E7] border-t border-[#E4E4E7]">
                {POLICY_CROSS_CHECKS.map((item) => (
                  <div key={item.rule} className="py-2.5 first:pt-2.5 last:pb-0">
                    <div className="flex items-center gap-2">
                      <span className="rounded bg-[#F4F4F5] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[#18181B]">
                        {item.rule}
                      </span>
                      <span className="text-xs font-semibold text-[#18181B]">{item.title}</span>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-[#52525B]">{item.detail}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* 1-Click Live Scenario Presets */}
            <div className="space-y-3 bg-[#FAFAFA]/60 p-5 lg:col-span-3">
              <h3 className="text-xs font-semibold text-[#18181B]">
                One-click seed live test scenario
              </h3>
              <p className="text-xs leading-relaxed text-[#52525B]">
                Insert real test transactions directly into your persistent ledger and pre-populate
                the Dispute Composer in one click:
              </p>

              <div className="space-y-2">
                <button
                  type="button"
                  disabled={seedingPreset !== null}
                  onClick={() => void handleSeedScenario('altered_invoice')}
                  className="fg-interactive fg-btn-press flex w-full cursor-pointer flex-col rounded-lg border border-[#E4E4E7] bg-white p-3 text-left hover:border-[#0F766E] disabled:opacity-60"
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#18181B]">
                      Altered restaurant invoice
                    </span>
                    {seedingPreset === 'altered_invoice' ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-[#0F766E]" />
                    ) : (
                      <span className="font-mono text-[11px] font-medium text-[#0F766E]">
                        RULE-EVID-01
                      </span>
                    )}
                  </div>
                  <span className="mt-1 text-[11px] leading-snug text-[#52525B]">
                    Seeds INR 4,850 Card POS dining debit vs INR 485 customer claim.
                  </span>
                </button>

                <button
                  type="button"
                  disabled={seedingPreset !== null}
                  onClick={() => void handleSeedScenario('upi_burst')}
                  className="fg-interactive fg-btn-press flex w-full cursor-pointer flex-col rounded-lg border border-[#E4E4E7] bg-white p-3 text-left hover:border-[#0F766E] disabled:opacity-60"
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#18181B]">
                      UPI mule burst (3 rapid txns)
                    </span>
                    {seedingPreset === 'upi_burst' ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-[#0F766E]" />
                    ) : (
                      <span className="font-mono text-[11px] font-medium text-[#0F766E]">
                        RULE-VEL-01
                      </span>
                    )}
                  </div>
                  <span className="mt-1 text-[11px] leading-snug text-[#52525B]">
                    Seeds 3 rapid UPI transfers from DEV-UNK-882 totaling INR 74,200.
                  </span>
                </button>

                <button
                  type="button"
                  disabled={seedingPreset !== null}
                  onClick={() => void handleSeedScenario('corporate_hotel')}
                  className="fg-interactive fg-btn-press flex w-full cursor-pointer flex-col rounded-lg border border-[#E4E4E7] bg-white p-3 text-left hover:border-[#0F766E] disabled:opacity-60"
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#18181B]">
                      Legitimate corporate hotel
                    </span>
                    {seedingPreset === 'corporate_hotel' ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-[#0F766E]" />
                    ) : (
                      <span className="font-mono text-[11px] font-medium text-[#0F766E]">
                        RULE-FP-01
                      </span>
                    )}
                  </div>
                  <span className="mt-1 text-[11px] leading-snug text-[#52525B]">
                    Seeds authorized SME hotel checkout (INR 18,400) for false-positive check.
                  </span>
                </button>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* SECTION 2: Live Transaction Ledger (Bulk Import + Real-Time Entry + Table) */}
      <section className="rounded-xl border border-[#E4E4E7] bg-white">
        <div className="border-b border-[#E4E4E7] px-5 py-3.5">
          <h2 className="text-sm font-semibold text-[#18181B]">
            2. Live transaction ledger (bulk CSV/JSON import &amp; real-time entry)
          </h2>
          <p className="text-xs text-[#52525B]">
            Import batch ledger files or post individual test transactions, then select any row to
            initiate a dispute
          </p>
        </div>

        {/* Ingestion Split: Bulk Uploader + Real-Time Entry Form */}
        <div className="grid grid-cols-1 divide-y divide-[#E4E4E7] border-b border-[#E4E4E7] lg:grid-cols-12 lg:divide-x lg:divide-y-0">
          {/* Bulk CSV/JSON Uploader */}
          <div className="space-y-3 p-5 lg:col-span-5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-[#18181B]">
                Bulk import ledger file (.csv or .json)
              </h3>
              <span className="font-mono text-[11px] text-[#71717A]">Max 500 rows</span>
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setCsvDragActive(true);
              }}
              onDragLeave={() => setCsvDragActive(false)}
              onDrop={handleCsvDrop}
              onClick={() => !csvUploading && csvInputRef.current?.click()}
              className={`fg-interactive flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed px-4 py-7 text-center ${
                csvDragActive
                  ? 'border-[#0F766E] bg-[#F0FDFA]'
                  : 'border-[#D4D4D8] bg-[#FAFAFA] hover:border-[#0F766E] hover:bg-white'
              }`}
            >
              {csvUploading ? (
                <>
                  <Loader2 className="h-6 w-6 animate-spin text-[#0F766E]" />
                  <p className="mt-2 text-xs font-semibold text-[#18181B]">
                    Validating and importing ledger rows...
                  </p>
                </>
              ) : (
                <>
                  <FileSpreadsheet className="h-6 w-6 text-[#0F766E]" />
                  <p className="mt-2 text-xs font-semibold text-[#18181B]">
                    Drop a .csv or .json ledger file here, or click to browse
                  </p>
                  <p className="mt-1 text-[11px] text-[#52525B]">
                    Validates required columns and persists directly into your workspace ledger
                  </p>
                </>
              )}
              <input
                ref={csvInputRef}
                type="file"
                accept=".csv,.json"
                onChange={(e) => void handleBulkLedgerUpload(e.target.files?.[0] ?? null)}
                className="hidden"
              />
            </div>

            {csvError && (
              <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-[#BE123C]">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{csvError}</span>
              </div>
            )}

            {csvResult && (
              <div className="space-y-1.5 rounded-lg border border-[#99F6E4] bg-[#F0FDFA] p-3 text-xs">
                <div className="flex items-center justify-between font-medium text-[#0F766E]">
                  <span>
                    Imported{' '}
                    <strong className="font-mono font-semibold">{csvResult.imported_count}</strong>{' '}
                    transactions
                  </span>
                  {csvResult.skipped_count > 0 && (
                    <span className="font-mono text-[#B45309]">
                      Skipped: {csvResult.skipped_count}
                    </span>
                  )}
                </div>
                {csvResult.errors.length > 0 && (
                  <ul className="max-h-24 space-y-0.5 overflow-y-auto border-t border-[#99F6E4] pt-1.5 font-mono text-[11px] text-[#B45309]">
                    {csvResult.errors.map((errLine, idx) => (
                      <li key={idx}>{errLine}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>

          {/* Record Real-Time Test Transaction Form */}
          <form onSubmit={handleCreateTransaction} className="space-y-3 p-5 lg:col-span-7">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-[#18181B]">
                Record real-time test transaction
              </h3>
              <span className="text-[11px] text-[#52525B]">Appends immediately to account history</span>
            </div>

            {rtFeedback && (
              <div
                className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs ${
                  rtFeedback.type === 'ok'
                    ? 'border-emerald-200 bg-emerald-50 text-[#15803D]'
                    : 'border-rose-200 bg-rose-50 text-[#BE123C]'
                }`}
              >
                {rtFeedback.type === 'ok' ? (
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                ) : (
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                )}
                <span>{rtFeedback.text}</span>
              </div>
            )}

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#52525B]">
                  Account ID *
                </label>
                <input
                  type="text"
                  required
                  value={rtAccountId}
                  onChange={(e) => setRtAccountId(e.target.value)}
                  placeholder="ACC-USR-501"
                  className="fg-interactive w-full rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] px-2.5 py-1.5 font-mono text-xs text-[#18181B] focus:border-[#0F766E] focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#52525B]">
                  Account holder *
                </label>
                <input
                  type="text"
                  required
                  value={rtAccountHolder}
                  onChange={(e) => setRtAccountHolder(e.target.value)}
                  placeholder="Kavya Nair"
                  className="fg-interactive w-full rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] px-2.5 py-1.5 text-xs text-[#18181B] focus:border-[#0F766E] focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#52525B]">
                  Segment
                </label>
                <select
                  value={rtSegment}
                  onChange={(e) => setRtSegment(e.target.value)}
                  className="fg-interactive w-full rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] px-2.5 py-1.5 text-xs text-[#18181B] focus:border-[#0F766E] focus:bg-white focus:outline-none"
                >
                  <option value="Retail">Retail</option>
                  <option value="SME">SME</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#52525B]">
                  Channel
                </label>
                <select
                  value={rtChannel}
                  onChange={(e) => setRtChannel(e.target.value)}
                  className="fg-interactive w-full rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] px-2.5 py-1.5 text-xs text-[#18181B] focus:border-[#0F766E] focus:bg-white focus:outline-none"
                >
                  <option value="CARD_POS">Card POS</option>
                  <option value="CARD_ECOM">Card E-com</option>
                  <option value="UPI">UPI</option>
                  <option value="NEFT">NEFT</option>
                  <option value="IMPS">IMPS</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#52525B]">
                  Amount (INR) *
                </label>
                <input
                  type="number"
                  required
                  min="1"
                  step="0.01"
                  value={rtAmount}
                  onChange={(e) => setRtAmount(e.target.value)}
                  placeholder="4850"
                  className="fg-interactive w-full rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] px-2.5 py-1.5 font-mono text-xs text-[#18181B] focus:border-[#0F766E] focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#52525B]">
                  Merchant / payee *
                </label>
                <input
                  type="text"
                  required
                  value={rtMerchant}
                  onChange={(e) => setRtMerchant(e.target.value)}
                  placeholder="Deccan Bistro"
                  className="fg-interactive w-full rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] px-2.5 py-1.5 text-xs text-[#18181B] focus:border-[#0F766E] focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#52525B]">MCC</label>
                <input
                  type="text"
                  value={rtMcc}
                  onChange={(e) => setRtMcc(e.target.value)}
                  placeholder="5812"
                  className="fg-interactive w-full rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] px-2.5 py-1.5 font-mono text-xs text-[#18181B] focus:border-[#0F766E] focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#52525B]">City</label>
                <input
                  type="text"
                  value={rtCity}
                  onChange={(e) => setRtCity(e.target.value)}
                  placeholder="Hyderabad"
                  className="fg-interactive w-full rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] px-2.5 py-1.5 text-xs text-[#18181B] focus:border-[#0F766E] focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#52525B]">
                  Device ID
                </label>
                <input
                  type="text"
                  value={rtDevice}
                  onChange={(e) => setRtDevice(e.target.value)}
                  placeholder="DEV-KN-101"
                  className="fg-interactive w-full rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] px-2.5 py-1.5 font-mono text-xs text-[#18181B] focus:border-[#0F766E] focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#52525B]">Status</label>
                <select
                  value={rtStatus}
                  onChange={(e) => setRtStatus(e.target.value)}
                  className="fg-interactive w-full rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] px-2.5 py-1.5 text-xs text-[#18181B] focus:border-[#0F766E] focus:bg-white focus:outline-none"
                >
                  <option value="SETTLED">SETTLED</option>
                  <option value="PENDING">PENDING</option>
                  <option value="FLAGGED">FLAGGED</option>
                </select>
              </div>
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="submit"
                disabled={rtSubmitting}
                className="fg-interactive fg-btn-press inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#0F766E] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#115E59] disabled:opacity-60"
              >
                {rtSubmitting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Plus className="h-3.5 w-3.5" />
                )}
                <span>Record Live Transaction</span>
              </button>
            </div>
          </form>
        </div>

        {/* Searchable, Filterable Geist Mono Ledger Table */}
        <div className="p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <div className="relative w-full sm:w-72">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#71717A]" />
              <input
                type="text"
                value={ledgerSearch}
                onChange={(e) => setLedgerSearch(e.target.value)}
                placeholder="Search TXN, account, merchant, city..."
                aria-label="Search ledger transactions"
                className="fg-interactive w-full rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] py-1.5 pr-8 pl-8 text-xs text-[#18181B] placeholder:text-[#71717A] focus:border-[#0F766E] focus:bg-white focus:outline-none"
              />
              {ledgerSearch && (
                <button
                  type="button"
                  onClick={() => setLedgerSearch('')}
                  aria-label="Clear ledger search"
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 cursor-pointer text-[#71717A] hover:text-[#18181B]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div
                role="tablist"
                aria-label="Filter ledger by payment channel"
                className="inline-flex flex-wrap rounded-lg border border-[#E4E4E7] bg-[#F4F4F5] p-0.5"
              >
                {CHANNEL_FILTERS.map((ch) => {
                  const active = ledgerChannel === ch.id;
                  return (
                    <div
                      key={ch.id}
                      role="tab"
                      tabIndex={0}
                      aria-selected={active}
                      onClick={() => setLedgerChannel(ch.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setLedgerChannel(ch.id);
                        }
                      }}
                      className={`fg-interactive cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium select-none ${
                        active
                          ? 'bg-white font-semibold text-[#18181B] shadow-2xs ring-1 ring-[#E4E4E7]'
                          : 'text-[#52525B] hover:text-[#18181B]'
                      }`}
                    >
                      {ch.label}
                    </div>
                  );
                })}
              </div>

              <span className="font-mono text-xs text-[#52525B]">
                Showing {transactions.length} of {totalMatchingTxns}
              </span>
            </div>
          </div>

          {txnsLoading ? (
            <div className="space-y-2">
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="fg-skeleton h-11 rounded-lg border border-[#E4E4E7]" />
              ))}
            </div>
          ) : transactions.length === 0 ? (
            <div className="rounded-lg border border-dashed border-[#E4E4E7] bg-[#FAFAFA] px-4 py-8 text-center">
              <p className="text-xs font-semibold text-[#18181B]">
                No transactions match the current scope or filter
              </p>
              <p className="mt-1 text-xs text-[#52525B]">
                Record a live transaction above, upload a CSV/JSON template, or switch Data Scope to
                All Data.
              </p>
            </div>
          ) : (
            <div className="fg-scroll max-h-[420px] overflow-auto rounded-lg border border-[#E4E4E7]">
              <table className="w-full divide-y divide-[#E4E4E7] text-left text-xs">
                <thead className="sticky top-0 z-10 bg-[#F4F4F5] text-[#52525B]">
                  <tr>
                    <th className="px-3 py-2.5 font-medium">Transaction ID</th>
                    <th className="px-3 py-2.5 font-medium">Timestamp (IST)</th>
                    <th className="px-3 py-2.5 font-medium">Account</th>
                    <th className="px-3 py-2.5 font-medium">Merchant &amp; MCC</th>
                    <th className="px-3 py-2.5 font-medium">Channel</th>
                    <th className="px-3 py-2.5 font-medium">City &amp; device</th>
                    <th className="px-3 py-2.5 text-right font-medium">Amount</th>
                    <th className="px-3 py-2.5 text-right font-medium">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E4E4E7] bg-white">
                  {transactions.map((txn) => {
                    const isPrimary = txn.txn_id === primaryTxnId;
                    const isRelated = relatedTxnIds.includes(txn.txn_id);
                    const canLinkRelated =
                      selectedPrimaryTxn &&
                      selectedPrimaryTxn.account_id === txn.account_id &&
                      !isPrimary;

                    return (
                      <tr
                        key={txn.txn_id}
                        className={
                          isPrimary
                            ? 'bg-[#F0FDFA]'
                            : isRelated
                              ? 'bg-amber-50/40'
                              : 'hover:bg-[#FAFAFA]'
                        }
                      >
                        <td className="whitespace-nowrap px-3 py-2.5 font-mono font-medium text-[#18181B]">
                          <div className="flex items-center gap-1.5">
                            <span>{txn.txn_id}</span>
                            {txn.is_custom && (
                              <span className="rounded border border-[#99F6E4] bg-[#F0FDFA] px-1.5 py-0.2 font-sans text-[10px] font-semibold text-[#0F766E]">
                                Custom
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 font-mono text-[11px] text-[#52525B]">
                          {formatISTTimestamp(txn.timestamp_ist, true)}
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="font-medium text-[#18181B]">{txn.account_holder}</div>
                          <div className="font-mono text-[11px] text-[#71717A]">
                            {txn.account_id} · {txn.segment}
                          </div>
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="font-medium text-[#18181B]">{txn.merchant_name}</div>
                          <div className="font-mono text-[11px] text-[#71717A]">
                            MCC {txn.mcc || '5999'}
                            {txn.mcc_category ? ` · ${txn.mcc_category}` : ''}
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5">
                          <span
                            className={`rounded border px-1.5 py-0.5 text-[11px] font-medium ${getChannelBadgeClasses(
                              txn.channel,
                            )}`}
                          >
                            {formatChannelLabel(txn.channel)}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5">
                          <div className="text-[#18181B]">{txn.city || 'N/A'}</div>
                          <div className="font-mono text-[11px] text-[#71717A]">
                            {txn.device_id || 'N/A'}
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono font-semibold text-[#18181B]">
                          {formatINR(txn.amount_inr)}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-right">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            {canLinkRelated && (
                              <button
                                type="button"
                                onClick={() => toggleRelatedTxn(txn.txn_id)}
                                className={`fg-interactive cursor-pointer rounded border px-2 py-1 text-[11px] font-medium ${
                                  isRelated
                                    ? 'border-amber-300 bg-amber-50 text-[#B45309]'
                                    : 'border-[#E4E4E7] bg-white text-[#52525B] hover:bg-[#F4F4F5]'
                                }`}
                              >
                                {isRelated ? 'Linked' : '+ Related'}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => selectPrimaryForDispute(txn, true)}
                              className={`fg-interactive fg-btn-press inline-flex cursor-pointer items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                                isPrimary
                                  ? 'bg-[#0F766E] text-white'
                                  : 'border border-[#E4E4E7] bg-white text-[#0F766E] hover:border-[#0F766E] hover:bg-[#F0FDFA]'
                              }`}
                            >
                              {isPrimary ? (
                                <>
                                  <Check className="h-3 w-3" />
                                  <span>Selected</span>
                                </>
                              ) : (
                                <>
                                  <span>Dispute this txn</span>
                                  <ArrowDownRight className="h-3 w-3" />
                                </>
                              )}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {/* SECTION 3: Evidence Vault & New Dispute Request Composer */}
      <section
        ref={composerRef}
        className="grid grid-cols-1 gap-6 lg:grid-cols-12"
      >
        {/* Left: Multi-File Evidence Vault */}
        <div className="flex flex-col rounded-xl border border-[#E4E4E7] bg-white lg:col-span-6">
          <div className="border-b border-[#E4E4E7] px-5 py-3.5">
            <h2 className="text-sm font-semibold text-[#18181B]">
              3A. Multimodal Evidence Vault
            </h2>
            <p className="text-xs text-[#52525B]">
              Upload PNG, JPG, or PDF receipts and statements, then check files to attach to your
              dispute
            </p>
          </div>

          <div className="space-y-4 p-5">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#52525B]">
                  Document classification
                </label>
                <select
                  value={vaultDocType}
                  onChange={(e) => setVaultDocType(e.target.value)}
                  className="fg-interactive w-full rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] px-2.5 py-1.5 text-xs text-[#18181B] focus:border-[#0F766E] focus:bg-white focus:outline-none"
                >
                  {DOC_TYPES.map((dt) => (
                    <option key={dt} value={dt}>
                      {dt}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#52525B]">
                  Evidence note (optional)
                </label>
                <input
                  type="text"
                  value={vaultNotes}
                  onChange={(e) => setVaultNotes(e.target.value)}
                  placeholder="Customer emailed POS copy..."
                  className="fg-interactive w-full rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] px-2.5 py-1.5 text-xs text-[#18181B] focus:border-[#0F766E] focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setVaultDragActive(true);
              }}
              onDragLeave={() => setVaultDragActive(false)}
              onDrop={handleVaultDrop}
              onClick={() => !vaultUploading && vaultInputRef.current?.click()}
              className={`fg-interactive flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed px-4 py-6 text-center ${
                vaultDragActive
                  ? 'border-[#0F766E] bg-[#F0FDFA]'
                  : 'border-[#D4D4D8] bg-[#FAFAFA] hover:border-[#0F766E] hover:bg-white'
              }`}
            >
              {vaultUploading ? (
                <>
                  <Loader2 className="h-6 w-6 animate-spin text-[#0F766E]" />
                  <p className="mt-2 text-xs font-semibold text-[#18181B]">
                    Computing SHA-256 and storing evidence files...
                  </p>
                </>
              ) : (
                <>
                  <UploadCloud className="h-6 w-6 text-[#0F766E]" />
                  <p className="mt-2 text-xs font-semibold text-[#18181B]">
                    Drop one or multiple PNG, JPG, JPEG, or PDF files here
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#52525B]">
                    Up to 10 MB per file · Stored in isolated workspace vault
                  </p>
                </>
              )}
              <input
                ref={vaultInputRef}
                type="file"
                multiple
                accept=".png,.jpg,.jpeg,.pdf"
                onChange={(e) => void handleVaultFiles(e.target.files)}
                className="hidden"
              />
            </div>

            {vaultFeedback && (
              <div
                className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs ${
                  vaultFeedback.type === 'ok'
                    ? 'border-emerald-200 bg-emerald-50 text-[#15803D]'
                    : 'border-rose-200 bg-rose-50 text-[#BE123C]'
                }`}
              >
                {vaultFeedback.type === 'ok' ? (
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                ) : (
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                )}
                <span>{vaultFeedback.text}</span>
              </div>
            )}

            {/* Vault List */}
            <div>
              <div className="mb-2 flex items-center justify-between text-xs">
                <span className="font-semibold text-[#18181B]">
                  Vault files ({evidences.length})
                </span>
                <span className="font-mono text-[11px] text-[#0F766E]">
                  {selectedEvidenceFiles.length} checked for dispute
                </span>
              </div>

              {evidencesLoading ? (
                <div className="space-y-2">
                  {[1, 2, 3].map((i) => (
                    <div key={i} className="fg-skeleton h-14 rounded-lg border border-[#E4E4E7]" />
                  ))}
                </div>
              ) : evidences.length === 0 ? (
                <div className="rounded-lg border border-dashed border-[#E4E4E7] bg-[#FAFAFA] px-4 py-6 text-center text-xs text-[#52525B]">
                  No evidence files in this scope yet. Upload a receipt or PDF statement above.
                </div>
              ) : (
                <div className="fg-scroll max-h-[340px] divide-y divide-[#E4E4E7] overflow-y-auto rounded-lg border border-[#E4E4E7]">
                  {evidences.map((ev) => {
                    const checked = selectedEvidenceFiles.includes(ev.filename);
                    const isPdf = isPdfFilename(ev.filename);
                    return (
                      <div
                        key={ev.evidence_id || ev.filename}
                        className={`flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs ${
                          checked ? 'bg-[#F0FDFA]' : 'bg-white hover:bg-[#FAFAFA]'
                        }`}
                      >
                        <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-2.5">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleEvidenceSelection(ev.filename)}
                            className="mt-1 h-4 w-4 shrink-0 cursor-pointer rounded border-[#D4D4D8] accent-[#0F766E]"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {isPdf ? (
                                <FileText className="h-3.5 w-3.5 shrink-0 text-[#BE123C]" />
                              ) : (
                                <FileImage className="h-3.5 w-3.5 shrink-0 text-[#0F766E]" />
                              )}
                              <span className="truncate font-mono font-medium text-[#18181B]">
                                {ev.original_name || ev.filename}
                              </span>
                              {ev.is_custom && (
                                <span className="rounded border border-[#99F6E4] bg-[#F0FDFA] px-1.5 py-0.2 text-[10px] font-semibold text-[#0F766E]">
                                  Custom
                                </span>
                              )}
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#52525B]">
                              <span>{ev.doc_type}</span>
                              <span>·</span>
                              <span className="font-mono">{formatFileSize(ev.size_bytes)}</span>
                              {ev.sha256 && (
                                <>
                                  <span>·</span>
                                  <span className="font-mono text-[#71717A]">
                                    sha256:{ev.sha256.slice(0, 10)}
                                  </span>
                                </>
                              )}
                            </div>
                          </div>
                        </label>

                        <button
                          type="button"
                          onClick={() => setPreviewEvidence(ev)}
                          className="fg-interactive inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-md border border-[#E4E4E7] bg-white px-2 py-1 text-[11px] font-medium text-[#18181B] hover:bg-[#F4F4F5]"
                        >
                          <Eye className="h-3 w-3 text-[#0F766E]" />
                          <span>Preview</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right: Raise New Dispute Request Composer */}
        <div className="flex flex-col rounded-xl border border-[#E4E4E7] bg-white lg:col-span-6">
          <div className="border-b border-[#E4E4E7] px-5 py-3.5">
            <h2 className="text-sm font-semibold text-[#18181B]">
              3B. Raise new dispute request
            </h2>
            <p className="text-xs text-[#52525B]">
              Link real ledger transactions and Evidence Vault files, then launch Gemini triage
            </p>
          </div>

          <form onSubmit={handleCreateDispute} className="flex flex-1 flex-col justify-between space-y-4 p-5">
            <div className="space-y-4">
              {composerError && (
                <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-[#BE123C]">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{composerError}</span>
                </div>
              )}

              {/* Primary Transaction Picker */}
              <div>
                <label className="mb-1 block text-xs font-medium text-[#18181B]">
                  Primary disputed transaction *
                </label>
                <select
                  required
                  value={primaryTxnId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setPrimaryTxnId(nextId);
                    setRelatedTxnIds([]);
                    const found = transactions.find((t) => t.txn_id === nextId);
                    if (found) {
                      setClaimedAmount(String(found.amount_inr));
                    }
                  }}
                  className="fg-interactive w-full rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] px-3 py-2 font-mono text-xs text-[#18181B] focus:border-[#0F766E] focus:bg-white focus:outline-none"
                >
                  {transactions.length === 0 ? (
                    <option value="">No transactions loaded - add one above</option>
                  ) : (
                    transactions.map((t) => (
                      <option key={t.txn_id} value={t.txn_id}>
                        {t.txn_id} | {t.account_id} ({t.account_holder}) | {t.merchant_name} |{' '}
                        {formatINR(t.amount_inr)}
                        {t.is_custom ? ' [Custom]' : ''}
                      </option>
                    ))
                  )}
                </select>

                {selectedPrimaryTxn && (
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] px-3 py-2 text-xs">
                    <div>
                      <span className="font-semibold text-[#18181B]">
                        {selectedPrimaryTxn.account_holder}
                      </span>{' '}
                      <span className="font-mono text-[#52525B]">
                        ({selectedPrimaryTxn.account_id})
                      </span>{' '}
                      · <span className="text-[#52525B]">{selectedPrimaryTxn.merchant_name}</span>
                    </div>
                    <span className="font-mono font-semibold text-[#18181B]">
                      Ledger: {formatINR(selectedPrimaryTxn.amount_inr)}
                    </span>
                  </div>
                )}
              </div>

              {/* Optional Related Transactions (same account) */}
              {sameAccountTransactions.length > 0 && (
                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <label className="text-xs font-medium text-[#18181B]">
                      Related transactions on {selectedPrimaryTxn?.account_id} (optional)
                    </label>
                    <span className="font-mono text-[11px] text-[#52525B]">
                      {relatedTxnIds.length} linked
                    </span>
                  </div>
                  <div className="fg-scroll max-h-28 divide-y divide-[#E4E4E7] overflow-y-auto rounded-lg border border-[#E4E4E7] bg-[#FAFAFA]">
                    {sameAccountTransactions.map((rel) => {
                      const checked = relatedTxnIds.includes(rel.txn_id);
                      return (
                        <label
                          key={rel.txn_id}
                          className="flex cursor-pointer items-center justify-between gap-2 px-3 py-1.5 text-xs hover:bg-white"
                        >
                          <span className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleRelatedTxn(rel.txn_id)}
                              className="h-3.5 w-3.5 rounded border-[#D4D4D8] accent-[#0F766E]"
                            />
                            <span className="font-mono font-medium text-[#18181B]">
                              {rel.txn_id}
                            </span>
                            <span className="truncate text-[#52525B]">{rel.merchant_name}</span>
                          </span>
                          <span className="font-mono font-medium text-[#18181B]">
                            {formatINR(rel.amount_inr)}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Dispute Title + Claimed Amount */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-medium text-[#18181B]">
                    Dispute title *
                  </label>
                  <input
                    type="text"
                    required
                    value={disputeTitle}
                    onChange={(e) => setDisputeTitle(e.target.value)}
                    placeholder="Altered dinner receipt amount at Deccan Bistro"
                    className="fg-interactive w-full rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] px-3 py-2 text-xs text-[#18181B] focus:border-[#0F766E] focus:bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-[#18181B]">
                    Claimed amount (INR)
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="0.01"
                    value={claimedAmount}
                    onChange={(e) => setClaimedAmount(e.target.value)}
                    placeholder={
                      selectedPrimaryTxn ? String(selectedPrimaryTxn.amount_inr) : '4850'
                    }
                    className="fg-interactive w-full rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] px-3 py-2 font-mono text-xs text-[#18181B] focus:border-[#0F766E] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              {selectedPrimaryTxn && composerHasDiscrepancy && (
                <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-[#B45309]">
                  Ledger posted{' '}
                  <strong className="font-mono">{formatINR(selectedPrimaryTxn.amount_inr)}</strong>{' '}
                  vs customer claimed{' '}
                  <strong className="font-mono">{formatINR(parsedClaimedPreview)}</strong>. Gemini
                  will evaluate this discrepancy under{' '}
                  <span className="font-mono font-semibold">RULE-EVID-01</span>.
                </div>
              )}

              {/* Customer Claim Narrative */}
              <div>
                <label className="mb-1 block text-xs font-medium text-[#18181B]">
                  Customer claim narrative *
                </label>
                <textarea
                  required
                  rows={3}
                  value={customerClaim}
                  onChange={(e) => setCustomerClaim(e.target.value)}
                  placeholder="Describe what the account holder reported, receipt discrepancies, or unauthorized transfer context..."
                  className="fg-interactive w-full rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] px-3 py-2 text-xs leading-relaxed text-[#18181B] focus:border-[#0F766E] focus:bg-white focus:outline-none"
                />
              </div>

              {/* Selected Evidence Summary */}
              <div>
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <span className="font-medium text-[#18181B]">
                    Attached Evidence Vault files ({selectedEvidenceFiles.length})
                  </span>
                  {selectedEvidenceFiles.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedEvidenceFiles([])}
                      className="cursor-pointer text-[11px] text-[#52525B] hover:text-[#18181B]"
                    >
                      Clear all
                    </button>
                  )}
                </div>

                {selectedEvidenceFiles.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-[#E4E4E7] bg-[#FAFAFA] px-3 py-2 text-xs text-[#52525B]">
                    No evidence files checked yet. Check files in the Evidence Vault on the left to
                    include receipts or PDFs (optional).
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {selectedEvidenceFiles.map((fname) => (
                      <span
                        key={fname}
                        className="inline-flex items-center gap-1.5 rounded-md border border-[#99F6E4] bg-[#F0FDFA] px-2 py-1 font-mono text-[11px] font-medium text-[#0F766E]"
                      >
                        <span className="max-w-[200px] truncate">{fname}</span>
                        <button
                          type="button"
                          onClick={() => toggleEvidenceSelection(fname)}
                          aria-label={`Remove ${fname}`}
                          className="cursor-pointer rounded hover:bg-[#CCFBF1]"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="border-t border-[#E4E4E7] pt-4">
              <button
                type="submit"
                disabled={composerSubmitting || !primaryTxnId}
                className="fg-interactive fg-btn-press inline-flex min-h-[42px] w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-[#0F766E] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#115E59] focus:outline-none focus:ring-2 focus:ring-[#0F766E] focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {composerSubmitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Creating dispute case...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    <span>Create Dispute &amp; Open in Triage Desk</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      </section>

      {/* Evidence Preview Modal */}
      {previewEvidence && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Preview ${previewEvidence.filename}`}
          onClick={() => setPreviewEvidence(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/75 p-4 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[90dvh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-[#E4E4E7] bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#E4E4E7] px-4 py-3">
              <div className="min-w-0">
                <p className="truncate font-mono text-xs font-semibold text-[#18181B]">
                  {previewEvidence.original_name || previewEvidence.filename}
                </p>
                <p className="font-mono text-[11px] text-[#52525B]">
                  {previewEvidence.doc_type} · {formatFileSize(previewEvidence.size_bytes)} · sha256:
                  {previewEvidence.sha256.slice(0, 16)}
                </p>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <a
                  href={withAuthToken(previewEvidence.url)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="fg-interactive inline-flex items-center gap-1 rounded-lg border border-[#E4E4E7] bg-white px-2.5 py-1.5 text-xs font-medium text-[#18181B] hover:bg-[#F4F4F5]"
                >
                  <span>Open in tab</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
                <button
                  type="button"
                  onClick={() => setPreviewEvidence(null)}
                  aria-label="Close preview"
                  className="fg-interactive cursor-pointer rounded-lg p-1.5 text-[#52525B] hover:bg-[#F4F4F5] hover:text-[#18181B]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-auto bg-[#F4F4F5] p-4">
              {isImageFilename(previewEvidence.filename) ? (
                <img
                  src={withAuthToken(previewEvidence.url)}
                  alt={previewEvidence.filename}
                  className="mx-auto max-h-[76dvh] rounded-lg object-contain"
                />
              ) : isPdfFilename(previewEvidence.filename) ? (
                <iframe
                  src={`${withAuthToken(previewEvidence.url)}#toolbar=0&navpanes=0`}
                  title={previewEvidence.filename}
                  className="h-[74dvh] w-full rounded-lg border border-[#E4E4E7] bg-white"
                />
              ) : (
                <p className="py-12 text-center text-xs text-[#52525B]">
                  Use Open in tab above to inspect this file.
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
