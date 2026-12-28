import type {
  ApprovalRequestPayload,
  AuthMeResponse,
  AuthTokenResponse,
  CaseDetail,
  CaseListResponse,
  CaseSummary,
  CreateDisputePayload,
  DataScope,
  DemoSessionPayload,
  EvidenceListResponse,
  EvidenceUploadResponse,
  HealthResponse,
  LoginPayload,
  PrivacyPolicyResponse,
  QAResponse,
  SignupPayload,
  Transaction,
  TransactionCreatePayload,
  TransactionListResponse,
  TransactionUploadResponse,
  TriageResponse,
  UploadCustomCasePayload,
} from './types';

export const TOKEN_STORAGE_KEY = 'finguard_v2_token';

type UnauthorizedHandler = () => void;
let unauthorizedListener: UnauthorizedHandler | null = null;

export function setUnauthorizedHandler(handler: UnauthorizedHandler | null): void {
  unauthorizedListener = handler;
}

export function getStoredToken(): string | null {
  try {
    return window.localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string): void {
  try {
    window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } catch {
    // Ignore storage quota errors
  }
}

export function clearStoredToken(): void {
  try {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function withAuthToken(url: string): string {
  if (!url) return url;
  const token = getStoredToken();
  if (!token) return url;
  if (url.includes('token=')) return url;

  const isProtectedAsset =
    url.startsWith('/evidence/') ||
    url.includes('/evidence/') ||
    url.startsWith('/api/transactions/templates/') ||
    url.includes('/api/transactions/templates/');

  if (!isProtectedAsset) return url;

  const hashIndex = url.indexOf('#');
  const base = hashIndex >= 0 ? url.slice(0, hashIndex) : url;
  const hash = hashIndex >= 0 ? url.slice(hashIndex) : '';
  const separator = base.includes('?') ? '&' : '?';
  return `${base}${separator}token=${encodeURIComponent(token)}${hash}`;
}

export class ApiError extends Error {
  status: number;
  detail: string;

  constructor(status: number, detail: string) {
    super(detail);
    this.name = 'ApiError';
    this.status = status;
    this.detail = detail;
  }

  get isNotImplemented(): boolean {
    return this.status === 501;
  }

  get isUnauthorized(): boolean {
    return this.status === 401;
  }
}

async function parseErrorDetail(res: Response): Promise<string> {
  try {
    const data = (await res.json()) as { detail?: unknown };
    if (typeof data.detail === 'string') {
      return data.detail;
    }
    if (Array.isArray(data.detail)) {
      return data.detail
        .map((item) => {
          if (typeof item === 'object' && item !== null && 'msg' in item) {
            return String((item as { msg: unknown }).msg);
          }
          return JSON.stringify(item);
        })
        .join('; ');
    }
  } catch {
    // Fall back to HTTP status text
  }
  return res.statusText || `Request failed with HTTP ${res.status}`;
}

async function requestJson<T>(
  url: string,
  init?: RequestInit,
  options?: { skipUnauthorizedRedirect?: boolean },
): Promise<T> {
  const headers = new Headers(init?.headers || {});
  const token = getStoredToken();
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(url, {
    ...init,
    headers,
    credentials: 'include',
  });

  if (!res.ok) {
    const detail = await parseErrorDetail(res);
    if (res.status === 401 && !options?.skipUnauthorizedRedirect) {
      clearStoredToken();
      if (unauthorizedListener) {
        unauthorizedListener();
      }
    }
    throw new ApiError(res.status, detail);
  }
  return (await res.json()) as T;
}

// Public & Auth Endpoints

export async function fetchHealth(): Promise<HealthResponse> {
  return requestJson<HealthResponse>('/health', undefined, { skipUnauthorizedRedirect: true });
}

export async function fetchPrivacyPolicy(): Promise<PrivacyPolicyResponse> {
  return requestJson<PrivacyPolicyResponse>('/api/auth/privacy-policy', undefined, {
    skipUnauthorizedRedirect: true,
  });
}

export async function signupUser(payload: SignupPayload): Promise<AuthTokenResponse> {
  const res = await requestJson<AuthTokenResponse>(
    '/api/auth/signup',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
    { skipUnauthorizedRedirect: true },
  );
  if (res.access_token) {
    setStoredToken(res.access_token);
  }
  return res;
}

export async function loginUser(payload: LoginPayload): Promise<AuthTokenResponse> {
  const res = await requestJson<AuthTokenResponse>(
    '/api/auth/login',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
    { skipUnauthorizedRedirect: true },
  );
  if (res.access_token) {
    setStoredToken(res.access_token);
  }
  return res;
}

export async function createDemoSession(payload: DemoSessionPayload): Promise<AuthTokenResponse> {
  const res = await requestJson<AuthTokenResponse>(
    '/api/auth/demo',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
    { skipUnauthorizedRedirect: true },
  );
  if (res.access_token) {
    setStoredToken(res.access_token);
  }
  return res;
}

export async function fetchAuthMe(): Promise<AuthMeResponse> {
  return requestJson<AuthMeResponse>('/api/auth/me', undefined, {
    skipUnauthorizedRedirect: true,
  });
}

export async function logoutUser(): Promise<void> {
  try {
    await requestJson<{ status: string }>(
      '/api/auth/logout',
      { method: 'POST' },
      { skipUnauthorizedRedirect: true },
    );
  } finally {
    clearStoredToken();
  }
}

export async function resetWorkspace(): Promise<{ status: string; deleted?: Record<string, number> }> {
  return requestJson<{ status: string; deleted?: Record<string, number> }>(
    '/api/workspace/reset',
    { method: 'POST' },
  );
}

// Cases & Triage Endpoints

export async function fetchCases(scope: DataScope = 'all'): Promise<CaseListResponse> {
  const params = new URLSearchParams({ scope });
  return requestJson<CaseListResponse>(`/api/cases?${params.toString()}`);
}

export async function fetchCaseDetail(caseId: string): Promise<CaseDetail> {
  return requestJson<CaseDetail>(`/api/cases/${encodeURIComponent(caseId)}`);
}

export async function createDisputeCase(payload: CreateDisputePayload): Promise<CaseSummary> {
  const data = await requestJson<CaseSummary | { case: CaseSummary }>('/api/cases', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (data && typeof data === 'object' && 'case' in data && data.case) {
    return data.case;
  }
  return data as CaseSummary;
}

export async function attachCaseEvidences(
  caseId: string,
  evidenceFilenames: string[],
): Promise<CaseDetail> {
  return requestJson<CaseDetail>(`/api/cases/${encodeURIComponent(caseId)}/evidences`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ evidence_filenames: evidenceFilenames }),
  });
}

export async function runCaseTriage(caseId: string): Promise<TriageResponse> {
  return requestJson<TriageResponse>(`/api/cases/${encodeURIComponent(caseId)}/triage`, {
    method: 'POST',
  });
}

export async function submitActionDecision(
  caseId: string,
  payload: ApprovalRequestPayload,
): Promise<Record<string, unknown>> {
  return requestJson<Record<string, unknown>>(
    `/api/cases/${encodeURIComponent(caseId)}/actions/approve`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
  );
}

export async function askCaseCopilot(caseId: string, question: string): Promise<QAResponse> {
  return requestJson<QAResponse>(`/api/cases/${encodeURIComponent(caseId)}/qa`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question }),
  });
}

export async function uploadCustomCase(payload: UploadCustomCasePayload): Promise<CaseSummary> {
  const form = new FormData();
  form.append('title', payload.title.trim());
  form.append('account_holder', payload.account_holder.trim());
  form.append('segment', payload.segment);
  form.append('channel', payload.channel);
  form.append('amount_inr', String(payload.amount_inr));
  if (
    payload.claimed_amount_inr !== undefined &&
    !Number.isNaN(payload.claimed_amount_inr) &&
    payload.claimed_amount_inr > 0
  ) {
    form.append('claimed_amount_inr', String(payload.claimed_amount_inr));
  }
  form.append('merchant_name', payload.merchant_name.trim());
  form.append('customer_claim', payload.customer_claim.trim());
  if (payload.file) {
    form.append('file', payload.file);
  }

  return requestJson<CaseSummary>('/api/cases/upload-custom', {
    method: 'POST',
    body: form,
  });
}

// Data & Evidence Studio Endpoints

export interface FetchTransactionsParams {
  scope?: DataScope;
  account_id?: string;
  channel?: string;
  search?: string;
  limit?: number;
}

export async function fetchTransactions(
  params: FetchTransactionsParams = {},
): Promise<TransactionListResponse> {
  const qs = new URLSearchParams();
  qs.set('scope', params.scope || 'all');
  if (params.account_id) qs.set('account_id', params.account_id);
  if (params.channel && params.channel !== 'all') qs.set('channel', params.channel);
  if (params.search) qs.set('search', params.search);
  qs.set('limit', String(params.limit ?? 100));

  return requestJson<TransactionListResponse>(`/api/transactions?${qs.toString()}`);
}

export async function createTransaction(
  payload: TransactionCreatePayload,
): Promise<Transaction> {
  const data = await requestJson<{ transaction?: Transaction } & Partial<Transaction>>(
    '/api/transactions',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
  );
  if (data.transaction) {
    return data.transaction;
  }
  return data as Transaction;
}

export async function uploadTransactionsFile(file: File): Promise<TransactionUploadResponse> {
  const form = new FormData();
  form.append('file', file);
  return requestJson<TransactionUploadResponse>('/api/transactions/upload', {
    method: 'POST',
    body: form,
  });
}

export async function fetchEvidences(scope: DataScope = 'all'): Promise<EvidenceListResponse> {
  const qs = new URLSearchParams({ scope });
  return requestJson<EvidenceListResponse>(`/api/evidences?${qs.toString()}`);
}

export async function uploadEvidenceFiles(params: {
  files: File[];
  doc_type: string;
  notes?: string;
}): Promise<EvidenceUploadResponse> {
  const form = new FormData();
  for (const file of params.files) {
    form.append('files', file);
  }
  form.append('doc_type', params.doc_type);
  form.append('notes', params.notes || '');

  return requestJson<EvidenceUploadResponse>('/api/evidences/upload', {
    method: 'POST',
    body: form,
  });
}
