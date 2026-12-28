import type {
  ApprovalRequestPayload,
  CaseDetail,
  CaseListResponse,
  CaseSummary,
  HealthResponse,
  QAResponse,
  TriageResponse,
  UploadCustomCasePayload,
} from './types';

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

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) {
    const detail = await parseErrorDetail(res);
    throw new ApiError(res.status, detail);
  }
  return (await res.json()) as T;
}

export async function fetchHealth(): Promise<HealthResponse> {
  return requestJson<HealthResponse>('/health');
}

export async function fetchCases(): Promise<CaseListResponse> {
  return requestJson<CaseListResponse>('/api/cases');
}

export async function fetchCaseDetail(caseId: string): Promise<CaseDetail> {
  return requestJson<CaseDetail>(`/api/cases/${encodeURIComponent(caseId)}`);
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
