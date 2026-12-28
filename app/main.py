"""FastAPI application for FinGuard AI v2.0 (3-tier multi-user workspace + Gemini 4 triage)."""

from __future__ import annotations

import csv
import io
import json
import logging
import mimetypes
import os
import secrets
import uuid
from pathlib import Path
from typing import Any, Optional

from fastapi import Depends, FastAPI, File, Form, HTTPException, Query, Request, Response, UploadFile, status
from fastapi.responses import FileResponse, HTMLResponse

from .auth import (
    clear_session_cookie,
    create_access_token,
    get_current_user,
    get_optional_user,
    hash_password,
    set_session_cookie,
    to_public_user_profile,
    verify_password,
)
from .data_store import (
    ALLOWED_UPLOAD_EXTENSIONS,
    APP_DIR,
    BASE_DIR,
    _is_safe_single_filename,
    now_ist_iso,
)
from .gemini_service import (
    GeminiServiceError,
    build_simulated_execution_details,
    get_model_config,
    is_mock_mode,
    run_case_qa,
    run_full_triage,
)
from .privacy_policy import PRIVACY_POLICY_VERSION, get_privacy_policy_payload
from .schemas import (
    ApprovalRequest,
    AttachEvidenceRequest,
    AuditEntry,
    AuthTokenResponse,
    CreateDisputeCaseRequest,
    DataScope,
    DemoSessionRequest,
    LoginRequest,
    MeResponse,
    PrivacyPolicyResponse,
    QARequest,
    QAResponse,
    SignupRequest,
    TransactionBulkUploadResponse,
    TransactionCreateRequest,
    TriageResponse,
)
from .storage import StorageBackend, UserScopedStore, get_storage_backend

logger = logging.getLogger("finguard.api")

APP_VERSION = "2.0.0"
FRONTEND_DIST_DIR = BASE_DIR / "frontend" / "dist"
STATIC_DIR = APP_DIR / "static"
MAX_UPLOAD_BYTES = 10 * 1024 * 1024  # 10 MB
MAX_BULK_TXN_ROWS = 500

MEDIA_TYPE_MAP: dict[str, str] = {
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".pdf": "application/pdf",
}

ASSET_MEDIA_TYPE_MAP: dict[str, str] = {
    ".js": "application/javascript",
    ".mjs": "application/javascript",
    ".css": "text/css",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".ico": "image/x-icon",
    ".woff": "font/woff",
    ".woff2": "font/woff2",
    ".ttf": "font/ttf",
    ".json": "application/json",
    ".map": "application/json",
}

SYNTHETIC_TEMPLATE_TRANSACTIONS: list[dict[str, Any]] = [
    {
        "txn_id": "TXN-TPL-9001",
        "account_id": "ACC-2040",
        "account_holder": "Kavita Menon",
        "segment": "Retail",
        "timestamp_ist": "2026-12-27T21:14:00+05:30",
        "amount_inr": 3250.00,
        "channel": "CARD_POS",
        "merchant_name": "Banjara Fine Dining",
        "mcc": "5812",
        "mcc_category": "Eating Places and Restaurants",
        "city": "Hyderabad",
        "device_id": "DEV-2040-IOS",
        "ip_geo": "49.205.114.18 (Hyderabad, IN)",
        "status": "SETTLED",
    },
    {
        "txn_id": "TXN-TPL-9002",
        "account_id": "ACC-2088",
        "account_holder": "Arjun Kulkarni",
        "segment": "Retail",
        "timestamp_ist": "2026-12-28T01:41:10+05:30",
        "amount_inr": 45000.00,
        "channel": "UPI",
        "merchant_name": "quickcash.mule01@okaxis",
        "mcc": "4829",
        "mcc_category": "Money Transfer",
        "city": "Delhi",
        "device_id": "DEV-UNK-881",
        "ip_geo": "103.81.212.90 (New Delhi, IN)",
        "status": "SETTLED",
    },
    {
        "txn_id": "TXN-TPL-9003",
        "account_id": "ACC-2088",
        "account_holder": "Arjun Kulkarni",
        "segment": "Retail",
        "timestamp_ist": "2026-12-28T01:42:25+05:30",
        "amount_inr": 48000.00,
        "channel": "UPI",
        "merchant_name": "quickcash.mule02@okaxis",
        "mcc": "4829",
        "mcc_category": "Money Transfer",
        "city": "Delhi",
        "device_id": "DEV-UNK-881",
        "ip_geo": "103.81.212.90 (New Delhi, IN)",
        "status": "SETTLED",
    },
    {
        "txn_id": "TXN-TPL-9004",
        "account_id": "ACC-2088",
        "account_holder": "Arjun Kulkarni",
        "segment": "Retail",
        "timestamp_ist": "2026-12-28T01:43:40+05:30",
        "amount_inr": 49500.00,
        "channel": "UPI",
        "merchant_name": "quickcash.mule03@okicici",
        "mcc": "4829",
        "mcc_category": "Money Transfer",
        "city": "Delhi",
        "device_id": "DEV-UNK-881",
        "ip_geo": "103.81.212.90 (New Delhi, IN)",
        "status": "SETTLED",
    },
    {
        "txn_id": "TXN-TPL-9005",
        "account_id": "ACC-2095",
        "account_holder": "Meera Krishnan",
        "segment": "SME",
        "timestamp_ist": "2026-12-26T19:30:00+05:30",
        "amount_inr": 18400.00,
        "channel": "CARD_POS",
        "merchant_name": "Taj Coromandel Chennai",
        "mcc": "7011",
        "mcc_category": "Hotels and Lodging",
        "city": "Chennai",
        "device_id": "DEV-2095-CORP",
        "ip_geo": "115.99.42.11 (Chennai, IN)",
        "status": "SETTLED",
    },
]

TEMPLATE_CSV_COLUMNS: list[str] = [
    "txn_id",
    "account_id",
    "account_holder",
    "segment",
    "timestamp_ist",
    "amount_inr",
    "channel",
    "merchant_name",
    "mcc",
    "mcc_category",
    "city",
    "device_id",
    "ip_geo",
    "status",
]

app = FastAPI(
    title="FinGuard AI",
    description="Autonomous 3-tier multi-user multimodal fraud-triage platform powered by Gemini 4.",
    version=APP_VERSION,
)


def has_gemini_api_key() -> bool:
    """Return True if GEMINI_API_KEY is present in the environment without exposing its value."""
    return bool(os.environ.get("GEMINI_API_KEY", "").strip())


def get_model_routing() -> dict[str, str]:
    """Return verified Gemini 4 model routing configuration from environment or defaults."""
    return get_model_config()


def _serialize_model(value: Any) -> Any:
    """Convert Pydantic v2 models to plain dicts while leaving dicts/lists untouched."""
    if hasattr(value, "model_dump"):
        return value.model_dump()
    if isinstance(value, list):
        return [_serialize_model(item) for item in value]
    return value


def _extract_triage_summary(latest: Optional[Any]) -> tuple[str, Optional[int], Optional[str]]:
    """Return (triage_status, latest_score, latest_band) from stored triage state."""
    if latest is None:
        return ("pending", None, None)

    assessment = getattr(latest, "assessment", None)
    if assessment is None and isinstance(latest, dict):
        assessment = latest.get("assessment")

    if assessment is None:
        return ("triaged", None, None)

    score = getattr(assessment, "score", None) if not isinstance(assessment, dict) else assessment.get("score")
    band = getattr(assessment, "band", None) if not isinstance(assessment, dict) else assessment.get("band")
    return ("triaged", score, band)


def _enrich_case_summary(
    case: dict[str, Any],
    user_store: UserScopedStore,
    triage_map: Optional[dict[str, TriageResponse]] = None,
) -> dict[str, Any]:
    """Add evidence URLs and per-user triage status metadata to a case summary dict."""
    case_id = str(case["case_id"])
    latest = triage_map.get(case_id) if triage_map is not None else user_store.get_triage_result(case_id)
    triage_status, latest_score, latest_band = _extract_triage_summary(latest)

    enriched = dict(case)
    enriched["evidence_files"] = list(case.get("evidence_files") or [])
    enriched["evidence_urls"] = user_store.get_evidence_urls(enriched["evidence_files"])
    enriched["triage_status"] = triage_status
    enriched["latest_score"] = latest_score
    enriched["latest_band"] = latest_band
    enriched["is_custom"] = bool(case.get("is_custom", False))
    enriched["is_synthetic"] = bool(case.get("is_synthetic", True))
    return enriched


def _build_case_detail(case_id: str, user_store: UserScopedStore) -> dict[str, Any]:
    """Assemble full CaseDetail dictionary including linked txns, triage, audit_log, and qa_history."""
    case = user_store.get_case(case_id)
    if case is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Case '{case_id}' not found.")

    primary_txn_id = case.get("primary_txn_id")
    related_txn_ids = list(case.get("related_txn_ids") or [])
    account_id = str(case.get("account_id") or "")

    primary_txn = user_store.get_transaction(str(primary_txn_id)) if primary_txn_id else None
    related_txns = user_store.get_transactions_by_ids(related_txn_ids)
    recent_account_txns = user_store.get_recent_account_transactions(account_id, limit=10) if account_id else []

    detail = _enrich_case_summary(case, user_store)
    detail["primary_transaction"] = primary_txn
    detail["related_transactions"] = related_txns
    detail["recent_account_transactions"] = recent_account_txns
    detail["latest_triage"] = _serialize_model(user_store.get_triage_result(case_id))
    detail["audit_log"] = _serialize_model(user_store.get_audit_log(case_id))
    detail["qa_history"] = user_store.get_qa_messages(case_id)
    return detail


def get_active_ui_dir() -> Path:
    """Resolve active SPA directory: prefer frontend/dist/ when built, else fall back to app/static/."""
    if (FRONTEND_DIST_DIR / "index.html").is_file():
        return FRONTEND_DIST_DIR
    return STATIC_DIR


def _resolve_safe_asset_path(assets_dir: Path, file_path: str) -> Optional[Path]:
    """Safely resolve a relative asset path inside assets_dir, rejecting any path traversal."""
    if not file_path or "\x00" in file_path or "\\" in file_path or file_path.startswith("/"):
        return None
    parts = file_path.split("/")
    if any(part in {"", ".", ".."} for part in parts):
        return None
    if not assets_dir.is_dir():
        return None
    resolved_assets = assets_dir.resolve()
    candidate = (resolved_assets / file_path).resolve()
    if candidate == resolved_assets or not candidate.is_relative_to(resolved_assets):
        return None
    if not candidate.is_file():
        return None
    return candidate


# ===========================================================================
# SPA Shell & Static Asset Serving
# ===========================================================================


@app.get("/", response_class=HTMLResponse)
def serve_root(backend: StorageBackend = Depends(get_storage_backend)) -> Any:
    """Serve index.html from the active UI directory (frontend/dist/ or app/static/), or a placeholder."""
    index_path = get_active_ui_dir() / "index.html"
    if index_path.is_file():
        return FileResponse(index_path, media_type="text/html")

    routing = get_model_routing()
    placeholder_html = f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>FinGuard AI v2.0 — Backend Ready</title>
  <style>
    body {{ font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; margin: 2.5rem auto; max-width: 720px; padding: 0 1.25rem; color: #18181b; background: #fafafa; line-height: 1.6; }}
    code {{ background: #f4f4f5; padding: 0.15rem 0.4rem; border-radius: 4px; }}
    a {{ color: #0f766e; text-decoration: none; }}
    a:hover {{ text-decoration: underline; }}
    .card {{ border: 1px solid #e4e4e7; border-radius: 8px; padding: 1.25rem 1.5rem; background: #ffffff; }}
  </style>
</head>
<body>
  <h1>FinGuard AI v{APP_VERSION}</h1>
  <div class="card">
    <p>3-Tier FastAPI backend ({backend.backend_name}) is running. Analyst SPA will be served once <code>frontend/dist/index.html</code> is built.</p>
    <ul>
      <li><a href="/health">/health</a> — service health, storage backend &amp; Gemini 4 routing</li>
      <li><a href="/api/auth/privacy-policy">/api/auth/privacy-policy</a> — Privacy Policy &amp; AI Consent terms</li>
    </ul>
    <p><strong>Routing:</strong> <code>{routing["fast"]}</code> &rarr; <code>{routing["primary"]}</code> &rarr; <code>{routing["orchestrator"]}</code></p>
  </div>
</body>
</html>"""
    return HTMLResponse(content=placeholder_html, status_code=status.HTTP_200_OK)


@app.get("/assets/{file_path:path}")
def serve_frontend_asset(file_path: str) -> FileResponse:
    """Serve built Vite/React static assets safely from <active_ui_dir>/assets/."""
    assets_dir = get_active_ui_dir() / "assets"
    resolved = _resolve_safe_asset_path(assets_dir, file_path)
    if resolved is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Asset not found.")

    ext = resolved.suffix.lower()
    media_type = ASSET_MEDIA_TYPE_MAP.get(ext) or mimetypes.guess_type(resolved.name)[0] or "application/octet-stream"
    return FileResponse(path=resolved, media_type=media_type)


@app.get("/favicon.svg")
def serve_favicon() -> FileResponse:
    """Serve favicon.svg from the active UI directory when present."""
    favicon_path = get_active_ui_dir() / "favicon.svg"
    if not favicon_path.is_file():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Favicon not found.")
    return FileResponse(path=favicon_path, media_type="image/svg+xml")


# ===========================================================================
# Public Health Check
# ===========================================================================


@app.get("/health")
def health_check(backend: StorageBackend = Depends(get_storage_backend)) -> dict[str, Any]:
    """Return runtime health, 3-tier storage backend status, Gemini routing, and baseline counts."""
    return {
        "status": "ok",
        "version": APP_VERSION,
        "mock_mode": is_mock_mode(),
        "has_gemini_api_key": has_gemini_api_key(),
        "db_backend": backend.backend_name,
        "gcs_bucket_configured": backend.gcs_bucket_configured,
        "model_routing": get_model_routing(),
        "cases_loaded": backend.baseline_cases_count,
        "evidence_files_loaded": backend.baseline_evidences_count,
        "transactions_loaded": backend.baseline_transactions_count,
    }


# ===========================================================================
# Multi-User Auth, Mandatory Privacy Policy Consent & Workspace Reset
# ===========================================================================


@app.get("/api/auth/privacy-policy", response_model=PrivacyPolicyResponse)
def get_privacy_policy() -> dict[str, Any]:
    """Return the current FinGuard AI Privacy Policy & AI model training/verification consent terms."""
    return get_privacy_policy_payload()


def _validate_privacy_consent(accepted: bool, policy_version: str) -> None:
    if not accepted:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                "Privacy Policy consent is mandatory. Please review and accept the FinGuard AI "
                "Privacy Policy & AI Data Governance Terms before proceeding."
            ),
        )
    if policy_version.strip() != PRIVACY_POLICY_VERSION:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                f"Unsupported privacy_policy_version '{policy_version}'. "
                f"Expected '{PRIVACY_POLICY_VERSION}'."
            ),
        )


@app.post(
    "/api/auth/signup",
    status_code=status.HTTP_201_CREATED,
    response_model=AuthTokenResponse,
)
def signup_user(
    payload: SignupRequest,
    request: Request,
    response: Response,
    backend: StorageBackend = Depends(get_storage_backend),
) -> AuthTokenResponse:
    """Register a persistent analyst workspace account after verifying explicit privacy consent."""
    _validate_privacy_consent(payload.privacy_consent_accepted, payload.privacy_policy_version)

    email_norm = payload.email.strip().lower()
    if "@" not in email_norm or "." not in email_norm.split("@")[-1]:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please provide a valid email address.",
        )

    display_name = payload.display_name.strip()
    if not display_name:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="display_name cannot be blank.",
        )

    if backend.get_user_by_email(email_norm) is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"An account with email '{email_norm}' already exists.",
        )

    now_ts = now_ist_iso()
    user_id = f"USR-{uuid.uuid4().hex[:10].upper()}"
    user_record: dict[str, Any] = {
        "user_id": user_id,
        "email": email_norm,
        "password_hash": hash_password(payload.password),
        "display_name": display_name,
        "organization": payload.organization.strip(),
        "is_demo": False,
        "privacy_consent_accepted": True,
        "privacy_policy_version": PRIVACY_POLICY_VERSION,
        "privacy_consented_at_ist": now_ts,
        "created_at_ist": now_ts,
    }

    try:
        created = backend.create_user(user_record)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc

    token = create_access_token(user_id=user_id, email=email_norm, is_demo=False)
    set_session_cookie(response, token, request)
    return AuthTokenResponse(
        access_token=token,
        token_type="bearer",
        user=to_public_user_profile(created),
    )


@app.post("/api/auth/login", response_model=AuthTokenResponse)
def login_user(
    payload: LoginRequest,
    request: Request,
    response: Response,
    backend: StorageBackend = Depends(get_storage_backend),
) -> AuthTokenResponse:
    """Authenticate an existing FinGuard AI analyst account with email and password."""
    email_norm = payload.email.strip().lower()
    user = backend.get_user_by_email(email_norm)
    if user is None or not verify_password(payload.password, str(user.get("password_hash") or "")):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email address or password.",
        )

    token = create_access_token(
        user_id=str(user["user_id"]),
        email=str(user["email"]),
        is_demo=bool(user.get("is_demo", False)),
    )
    set_session_cookie(response, token, request)
    return AuthTokenResponse(
        access_token=token,
        token_type="bearer",
        user=to_public_user_profile(user),
    )


@app.post(
    "/api/auth/demo",
    status_code=status.HTTP_201_CREATED,
    response_model=AuthTokenResponse,
)
def launch_demo_session(
    payload: DemoSessionRequest,
    request: Request,
    response: Response,
    backend: StorageBackend = Depends(get_storage_backend),
) -> AuthTokenResponse:
    """Create an isolated persistent Demo Analyst workspace once privacy consent is accepted."""
    _validate_privacy_consent(payload.privacy_consent_accepted, payload.privacy_policy_version)

    short_id = uuid.uuid4().hex[:8].lower()
    user_id = f"USR-DEMO-{short_id.upper()}"
    demo_email = f"demo-{short_id}@demo.finguard.local"
    display_name = payload.display_name.strip() or "Demo Fraud Analyst"
    now_ts = now_ist_iso()

    user_record: dict[str, Any] = {
        "user_id": user_id,
        "email": demo_email,
        "password_hash": hash_password(secrets.token_urlsafe(24)),
        "display_name": display_name,
        "organization": "FinGuard Evaluation Workspace",
        "is_demo": True,
        "privacy_consent_accepted": True,
        "privacy_policy_version": PRIVACY_POLICY_VERSION,
        "privacy_consented_at_ist": now_ts,
        "created_at_ist": now_ts,
    }
    created = backend.create_user(user_record)
    token = create_access_token(user_id=user_id, email=demo_email, is_demo=True)
    set_session_cookie(response, token, request)
    return AuthTokenResponse(
        access_token=token,
        token_type="bearer",
        user=to_public_user_profile(created),
    )


@app.get("/api/auth/me", response_model=MeResponse)
def get_me(
    current_user: dict[str, Any] = Depends(get_current_user),
    backend: StorageBackend = Depends(get_storage_backend),
) -> dict[str, Any]:
    """Return the active user profile and workspace inventory counts."""
    user_store = UserScopedStore(backend, str(current_user["user_id"]))
    return {
        "user": to_public_user_profile(current_user),
        "workspace_stats": user_store.get_workspace_stats(),
    }


@app.post("/api/auth/logout")
def logout_user(response: Response) -> dict[str, str]:
    """Clear the HTTP-only session cookie."""
    clear_session_cookie(response)
    return {"status": "logged_out"}


@app.post("/api/workspace/reset")
def reset_workspace(
    current_user: dict[str, Any] = Depends(get_current_user),
    backend: StorageBackend = Depends(get_storage_backend),
) -> dict[str, Any]:
    """Purge only the authenticated user's custom transactions, evidences, cases, triage, and Q&A."""
    deleted = backend.reset_user_workspace(str(current_user["user_id"]))
    return {"status": "reset", "deleted": deleted}


# ===========================================================================
# Data & Evidence Studio — Live Transactions & Bulk Import
# ===========================================================================


@app.get("/api/transactions/templates/{fmt}")
def download_transaction_template(
    fmt: str,
    _optional_user: Optional[dict[str, Any]] = Depends(get_optional_user),
) -> Response:
    """Download a ready-to-import CSV or JSON template of 5 synthetic test transactions."""
    fmt_norm = fmt.strip().lower()
    if fmt_norm == "csv":
        buf = io.StringIO()
        writer = csv.DictWriter(buf, fieldnames=TEMPLATE_CSV_COLUMNS)
        writer.writeheader()
        for row in SYNTHETIC_TEMPLATE_TRANSACTIONS:
            writer.writerow({col: row.get(col, "") for col in TEMPLATE_CSV_COLUMNS})
        return Response(
            content=buf.getvalue(),
            media_type="text/csv; charset=utf-8",
            headers={
                "Content-Disposition": 'attachment; filename="finguard_test_transactions_template.csv"'
            },
        )
    if fmt_norm == "json":
        payload_text = json.dumps({"transactions": SYNTHETIC_TEMPLATE_TRANSACTIONS}, indent=2)
        return Response(
            content=payload_text,
            media_type="application/json; charset=utf-8",
            headers={
                "Content-Disposition": 'attachment; filename="finguard_test_transactions_template.json"'
            },
        )
    raise HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail=f"Unsupported template format '{fmt}'. Choose 'csv' or 'json'.",
    )


@app.get("/api/transactions")
def list_transactions(
    scope: DataScope = Query(default="all", description="Data scope: all, custom, or baseline."),
    account_id: Optional[str] = Query(default=None, description="Filter by account_id."),
    channel: Optional[str] = Query(default=None, description="Filter by channel (CARD_POS, UPI, etc.)."),
    search: Optional[str] = Query(default=None, description="Case-insensitive text search."),
    limit: int = Query(default=100, ge=1, le=1000, description="Max rows to return."),
    current_user: dict[str, Any] = Depends(get_current_user),
    backend: StorageBackend = Depends(get_storage_backend),
) -> dict[str, Any]:
    """List merged or scoped ledger transactions for the authenticated user."""
    user_store = UserScopedStore(backend, str(current_user["user_id"]), scope=scope)
    all_txns = user_store.list_transactions(scope=scope)

    acc_norm = account_id.strip().upper() if account_id and account_id.strip() else None
    chan_norm = channel.strip().upper() if channel and channel.strip() else None
    search_norm = search.strip().lower() if search and search.strip() else None

    matching: list[dict[str, Any]] = []
    for txn in all_txns:
        if acc_norm and str(txn.get("account_id") or "").upper() != acc_norm:
            continue
        if chan_norm and str(txn.get("channel") or "").upper() != chan_norm:
            continue
        if search_norm:
            haystack = " ".join(
                str(txn.get(k) or "")
                for k in (
                    "txn_id",
                    "account_id",
                    "account_holder",
                    "merchant_name",
                    "channel",
                    "city",
                    "mcc",
                    "mcc_category",
                    "status",
                )
            ).lower()
            if search_norm not in haystack:
                continue
        matching.append(txn)

    sliced = matching[:limit]
    return {
        "count": len(sliced),
        "total_matching": len(matching),
        "transactions": sliced,
    }


def _normalize_single_transaction_dict(raw: dict[str, Any], *, default_seq: int = 1) -> dict[str, Any]:
    """Validate and normalize a raw transaction dict for user ledger persistence."""
    account_id = str(raw.get("account_id") or "").strip()
    account_holder = str(raw.get("account_holder") or "").strip()
    channel = str(raw.get("channel") or "").strip().upper()
    merchant_name = str(raw.get("merchant_name") or "").strip()

    if not account_id:
        raise ValueError("Missing required field 'account_id'.")
    if not account_holder:
        raise ValueError("Missing required field 'account_holder'.")
    if not channel:
        raise ValueError("Missing required field 'channel'.")
    if not merchant_name:
        raise ValueError("Missing required field 'merchant_name'.")

    raw_amt = raw.get("amount_inr")
    if raw_amt is None or str(raw_amt).strip() == "":
        raise ValueError("Missing required field 'amount_inr'.")
    try:
        amount_inr = float(str(raw_amt).replace(",", "").strip())
    except ValueError as exc:
        raise ValueError(f"Invalid numeric amount_inr '{raw_amt}'.") from exc
    if amount_inr <= 0:
        raise ValueError("amount_inr must be greater than 0.")

    raw_txn_id = str(raw.get("txn_id") or "").strip()
    txn_id = raw_txn_id or f"TXN-USR-{uuid.uuid4().hex[:6].upper()}{default_seq:02d}"
    city = str(raw.get("city") or "").strip() or "Hyderabad"
    segment = str(raw.get("segment") or "").strip() or "Retail"
    timestamp_ist = str(raw.get("timestamp_ist") or "").strip() or now_ist_iso()
    mcc = str(raw.get("mcc") or "").strip() or "5999"
    mcc_category = str(raw.get("mcc_category") or "").strip() or "General Merchandise"
    device_id = str(raw.get("device_id") or "").strip() or f"DEV-USR-{account_id[-4:]}"
    ip_geo = str(raw.get("ip_geo") or "").strip() or f"49.205.112.44 ({city}, IN)"
    txn_status = str(raw.get("status") or "").strip().upper() or "SETTLED"

    return {
        "txn_id": txn_id,
        "account_id": account_id,
        "account_holder": account_holder,
        "segment": segment,
        "timestamp_ist": timestamp_ist,
        "amount_inr": round(amount_inr, 2),
        "channel": channel,
        "merchant_name": merchant_name,
        "mcc": mcc,
        "mcc_category": mcc_category,
        "city": city,
        "device_id": device_id,
        "ip_geo": ip_geo,
        "status": txn_status,
        "is_synthetic": True,
        "is_custom": True,
    }


@app.post("/api/transactions", status_code=status.HTTP_201_CREATED)
def create_transaction(
    payload: TransactionCreateRequest,
    current_user: dict[str, Any] = Depends(get_current_user),
    backend: StorageBackend = Depends(get_storage_backend),
) -> dict[str, Any]:
    """Record a single real-time test transaction into the authenticated user's persistent ledger."""
    try:
        normalized = _normalize_single_transaction_dict(payload.model_dump())
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    saved = backend.upsert_user_transactions(str(current_user["user_id"]), [normalized])
    return {"transaction": saved[0]}


@app.post(
    "/api/transactions/upload",
    status_code=status.HTTP_201_CREATED,
    response_model=TransactionBulkUploadResponse,
)
async def upload_transactions_bulk(
    file: UploadFile = File(...),
    current_user: dict[str, Any] = Depends(get_current_user),
    backend: StorageBackend = Depends(get_storage_backend),
) -> TransactionBulkUploadResponse:
    """Bulk import up to 500 synthetic test transactions from a .csv or .json file."""
    if not file.filename:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Missing upload filename.")

    ext = Path(file.filename).suffix.lower()
    if ext not in {".csv", ".json"}:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported transaction file extension '{ext or '(none)'}'. Upload a .csv or .json file.",
        )

    raw_bytes = await file.read(MAX_UPLOAD_BYTES + 1)
    if len(raw_bytes) == 0:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Uploaded transaction file is empty.")
    if len(raw_bytes) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="Transaction file exceeds 10 MB limit.")

    try:
        decoded_text = raw_bytes.decode("utf-8-sig")
    except UnicodeDecodeError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Transaction file must be UTF-8 encoded.",
        ) from exc

    raw_rows: list[Any]
    if ext == ".csv":
        reader = csv.DictReader(io.StringIO(decoded_text))
        if not reader.fieldnames:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="CSV file is missing header columns.")
        raw_rows = list(reader)
    else:
        try:
            parsed_json = json.loads(decoded_text)
        except json.JSONDecodeError as exc:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Invalid JSON syntax: {exc.msg}",
            ) from exc
        if isinstance(parsed_json, dict) and isinstance(parsed_json.get("transactions"), list):
            raw_rows = parsed_json["transactions"]
        elif isinstance(parsed_json, list):
            raw_rows = parsed_json
        else:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="JSON upload must be an array of transaction objects or {'transactions': [...]}.",
            )

    if len(raw_rows) == 0:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="No transaction rows found in file.")
    if len(raw_rows) > MAX_BULK_TXN_ROWS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Bulk upload exceeds maximum of {MAX_BULK_TXN_ROWS} rows per file.",
        )

    valid_txns: list[dict[str, Any]] = []
    errors: list[str] = []
    skipped = 0

    for idx, item in enumerate(raw_rows, start=1):
        if not isinstance(item, dict):
            skipped += 1
            errors.append(f"Row {idx}: expected an object/row mapping.")
            continue
        try:
            valid_txns.append(_normalize_single_transaction_dict(item, default_seq=idx))
        except ValueError as exc:
            skipped += 1
            errors.append(f"Row {idx}: {exc}")

    saved = (
        backend.upsert_user_transactions(str(current_user["user_id"]), valid_txns)
        if valid_txns
        else []
    )
    return TransactionBulkUploadResponse(
        imported_count=len(saved),
        skipped_count=skipped,
        errors=errors,
        transactions=saved,
    )


# ===========================================================================
# Data & Evidence Studio — Evidence Vault & Secure Blob Streaming
# ===========================================================================


@app.get("/api/evidences")
def list_evidences(
    scope: DataScope = Query(default="all", description="Data scope: all, custom, or baseline."),
    current_user: dict[str, Any] = Depends(get_current_user),
    backend: StorageBackend = Depends(get_storage_backend),
) -> dict[str, Any]:
    """List Evidence Vault items for the authenticated user."""
    user_store = UserScopedStore(backend, str(current_user["user_id"]), scope=scope)
    items = user_store.list_evidences(scope=scope)
    return {"count": len(items), "evidences": items}


@app.post("/api/evidences/upload", status_code=status.HTTP_201_CREATED)
async def upload_evidences(
    files: Optional[list[UploadFile]] = File(default=None),
    file: Optional[UploadFile] = File(default=None),
    doc_type: str = Form("Receipt / Invoice"),
    notes: str = Form(""),
    current_user: dict[str, Any] = Depends(get_current_user),
    backend: StorageBackend = Depends(get_storage_backend),
) -> dict[str, Any]:
    """Upload one or multiple PNG/JPG/JPEG/PDF evidence files into the user's Evidence Vault."""
    upload_list: list[UploadFile] = []
    if files:
        upload_list.extend(u for u in files if u is not None and u.filename)
    if file is not None and file.filename:
        upload_list.append(file)

    if not upload_list:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please attach at least one .png, .jpg, .jpeg, or .pdf evidence file.",
        )

    validated_payloads: list[tuple[str, bytes]] = []
    for item in upload_list:
        fname = item.filename or ""
        ext = Path(fname).suffix.lower()
        if ext not in ALLOWED_UPLOAD_EXTENSIONS:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    f"Unsupported file type '{ext or '(none)'}' for '{fname}'. "
                    f"Allowed extensions: {', '.join(sorted(ALLOWED_UPLOAD_EXTENSIONS))}."
                ),
            )
        raw = await item.read(MAX_UPLOAD_BYTES + 1)
        if len(raw) == 0:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Uploaded evidence file '{fname}' is empty.",
            )
        if len(raw) > MAX_UPLOAD_BYTES:
            raise HTTPException(
                status_code=413,
                detail=f"Evidence file '{fname}' exceeds the {MAX_UPLOAD_BYTES // (1024 * 1024)} MB size limit.",
            )
        validated_payloads.append((fname, raw))

    saved_records: list[dict[str, Any]] = []
    user_id = str(current_user["user_id"])
    for orig_name, raw_bytes in validated_payloads:
        meta = backend.save_user_evidence(
            user_id,
            original_name=orig_name,
            raw_bytes=raw_bytes,
            doc_type=doc_type,
            notes=notes,
            prefix="vault",
        )
        saved_records.append(meta)

    return {"uploaded_count": len(saved_records), "evidences": saved_records}


@app.get("/evidence/{filename}")
def get_evidence_file(
    filename: str,
    optional_user: Optional[dict[str, Any]] = Depends(get_optional_user),
    backend: StorageBackend = Depends(get_storage_backend),
) -> Response:
    """Serve baseline reference evidence publicly, or user-uploaded evidence with auth token/cookie."""
    if not _is_safe_single_filename(filename):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Evidence file not found.")

    # 1. Static baseline evidence files in evidence/ are served publicly
    static_path = backend.resolve_static_evidence_path(filename)
    if static_path is not None:
        ext = static_path.suffix.lower()
        media_type = MEDIA_TYPE_MAP.get(ext) or mimetypes.guess_type(static_path.name)[0] or "application/octet-stream"
        return FileResponse(path=static_path, media_type=media_type)

    # 2. Custom user-uploaded evidence requires authentication and strict tenant ownership
    if optional_user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required to view custom workspace evidence.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    blob_pair = backend.read_user_evidence_bytes(str(optional_user["user_id"]), filename)
    if blob_pair is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Evidence file not found.")

    raw_bytes, mime_type = blob_pair
    return Response(
        content=raw_bytes,
        media_type=mime_type,
        headers={"Cache-Control": "private, max-age=300"},
    )


# ===========================================================================
# Dispute Cases, Triage Pipeline, HITL Approvals & Grounded Q&A
# ===========================================================================


@app.get("/api/cases")
def list_cases(
    scope: DataScope = Query(default="all", description="Data scope: all, custom, or baseline."),
    channel: Optional[str] = Query(default=None, description="Filter by channel (UPI, CARD_POS, CARD_ECOM, NEFT)."),
    segment: Optional[str] = Query(default=None, description="Filter by account segment (Retail, SME)."),
    with_evidence: Optional[bool] = Query(default=None, description="Filter by whether evidence files are attached."),
    search: Optional[str] = Query(default=None, description="Case-insensitive text search across case metadata."),
    current_user: dict[str, Any] = Depends(get_current_user),
    backend: StorageBackend = Depends(get_storage_backend),
) -> dict[str, Any]:
    """Return dispute cases for the authenticated user's workspace with triage status."""
    user_store = UserScopedStore(backend, str(current_user["user_id"]), scope=scope)
    cases = user_store.list_cases(scope=scope)
    triage_map = user_store.get_all_triage_results()

    filtered: list[dict[str, Any]] = []
    channel_norm = channel.strip().upper() if channel else None
    segment_norm = segment.strip().lower() if segment else None
    search_norm = search.strip().lower() if search else None

    for case in cases:
        if channel_norm and str(case.get("channel", "")).upper() != channel_norm:
            continue
        if segment_norm and str(case.get("segment", "")).lower() != segment_norm:
            continue
        has_ev = bool(case.get("evidence_files"))
        if with_evidence is not None and has_ev != with_evidence:
            continue
        if search_norm:
            haystack = " ".join(
                str(case.get(key, ""))
                for key in (
                    "case_id",
                    "title",
                    "account_id",
                    "account_holder",
                    "merchant_name",
                    "customer_claim",
                    "channel",
                    "segment",
                )
            ).lower()
            if search_norm not in haystack:
                continue
        filtered.append(_enrich_case_summary(case, user_store, triage_map=triage_map))

    return {"count": len(filtered), "cases": filtered}


@app.post("/api/cases", status_code=status.HTTP_201_CREATED)
def create_dispute_case(
    payload: CreateDisputeCaseRequest,
    current_user: dict[str, Any] = Depends(get_current_user),
    backend: StorageBackend = Depends(get_storage_backend),
) -> dict[str, Any]:
    """Raise a new persistent dispute case linked to real transaction(s) in the user's ledger."""
    user_id = str(current_user["user_id"])
    user_store = UserScopedStore(backend, user_id, scope="all")

    primary_id = payload.primary_txn_id.strip()
    primary_txn = user_store.get_transaction(primary_id)
    if primary_txn is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Primary transaction '{primary_id}' was not found in your workspace ledger.",
        )

    ordered_related_ids: list[str] = [primary_id]
    for rel_raw in payload.related_txn_ids:
        rel_id = rel_raw.strip()
        if not rel_id or rel_id in ordered_related_ids:
            continue
        if user_store.get_transaction(rel_id) is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Related transaction '{rel_id}' was not found in your workspace ledger.",
            )
        ordered_related_ids.append(rel_id)

    clean_evidences: list[str] = []
    for ev_raw in payload.evidence_filenames:
        fname = ev_raw.strip()
        if not fname or fname in clean_evidences:
            continue
        if not user_store.evidence_exists(fname):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Evidence file '{fname}' was not found in your Evidence Vault.",
            )
        clean_evidences.append(fname)

    ledger_amount = float(primary_txn["amount_inr"])
    claimed_amount = (
        float(payload.claimed_amount_inr) if payload.claimed_amount_inr is not None else ledger_amount
    )
    case_id = f"CASE-USR-{uuid.uuid4().hex[:6].upper()}"

    case_record: dict[str, Any] = {
        "case_id": case_id,
        "title": payload.title.strip(),
        "account_id": str(primary_txn["account_id"]),
        "account_holder": str(primary_txn["account_holder"]),
        "segment": str(primary_txn.get("segment") or "Retail"),
        "primary_txn_id": primary_id,
        "related_txn_ids": ordered_related_ids,
        "channel": str(primary_txn["channel"]),
        "amount_inr": ledger_amount,
        "claimed_amount_inr": claimed_amount,
        "merchant_name": str(primary_txn["merchant_name"]),
        "timestamp_ist": str(primary_txn.get("timestamp_ist") or now_ist_iso()),
        "customer_claim": payload.customer_claim.strip(),
        "evidence_files": clean_evidences,
        "is_synthetic": True,
        "is_custom": True,
    }
    saved_case = backend.save_user_case(user_id, case_record)
    return _enrich_case_summary(saved_case, user_store)


@app.post("/api/cases/upload-custom", status_code=status.HTTP_201_CREATED)
async def upload_custom_case(
    title: str = Form(..., min_length=1),
    account_holder: str = Form(..., min_length=1),
    segment: str = Form("Retail"),
    channel: str = Form("CARD_POS"),
    amount_inr: float = Form(..., gt=0),
    claimed_amount_inr: Optional[str] = Form(None),
    merchant_name: str = Form(..., min_length=1),
    customer_claim: str = Form(..., min_length=1),
    file: Optional[UploadFile] = File(None),
    current_user: dict[str, Any] = Depends(get_current_user),
    backend: StorageBackend = Depends(get_storage_backend),
) -> dict[str, Any]:
    """Create a custom dispute case + synthetic transaction + optional evidence upload in user's DB workspace."""
    user_id = str(current_user["user_id"])
    user_store = UserScopedStore(backend, user_id, scope="all")

    parsed_claimed: Optional[float] = None
    if claimed_amount_inr is not None and claimed_amount_inr.strip() != "":
        try:
            parsed_claimed = float(claimed_amount_inr.strip())
        except ValueError as exc:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="claimed_amount_inr must be a valid positive number when provided.",
            ) from exc
        if parsed_claimed <= 0:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="claimed_amount_inr must be greater than 0 when provided.",
            )

    saved_files: list[str] = []
    if file is not None and file.filename:
        ext = Path(file.filename).suffix.lower()
        if ext not in ALLOWED_UPLOAD_EXTENSIONS:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    f"Unsupported file type '{ext or '(none)'}'. "
                    f"Allowed extensions: {', '.join(sorted(ALLOWED_UPLOAD_EXTENSIONS))}."
                ),
            )
        raw = await file.read(MAX_UPLOAD_BYTES + 1)
        if len(raw) == 0:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Uploaded evidence file is empty.")
        if len(raw) > MAX_UPLOAD_BYTES:
            raise HTTPException(
                status_code=413,
                detail=f"Uploaded evidence file exceeds the {MAX_UPLOAD_BYTES // (1024 * 1024)} MB size limit.",
            )
        ev_meta = backend.save_user_evidence(
            user_id,
            original_name=file.filename,
            raw_bytes=raw,
            doc_type="Receipt / Invoice",
            notes=f"Uploaded via quick dispute form for {title.strip()}",
            prefix="custom",
        )
        saved_files.append(str(ev_meta["filename"]))

    short_tok = uuid.uuid4().hex[:6].upper()
    case_id = f"CASE-USR-{short_tok}"
    txn_id = f"TXN-USR-{short_tok}"
    account_id = f"ACC-USR-{short_tok[:4]}"
    timestamp = now_ist_iso()
    norm_channel = channel.strip().upper() or "CARD_POS"
    norm_segment = segment.strip() or "Retail"
    effective_claimed = parsed_claimed if parsed_claimed is not None else float(amount_inr)

    custom_txn: dict[str, Any] = {
        "txn_id": txn_id,
        "account_id": account_id,
        "account_holder": account_holder.strip(),
        "segment": norm_segment,
        "timestamp_ist": timestamp,
        "amount_inr": round(float(amount_inr), 2),
        "channel": norm_channel,
        "merchant_name": merchant_name.strip(),
        "mcc": "5999",
        "mcc_category": "Custom Uploaded Dispute",
        "city": "Hyderabad",
        "device_id": f"DEV-USR-{short_tok[:4]}",
        "ip_geo": "49.205.112.44 (Hyderabad, IN)",
        "status": "DISPUTED",
        "is_synthetic": True,
        "is_custom": True,
    }
    backend.upsert_user_transactions(user_id, [custom_txn])

    case_record: dict[str, Any] = {
        "case_id": case_id,
        "title": title.strip(),
        "account_id": account_id,
        "account_holder": account_holder.strip(),
        "segment": norm_segment,
        "primary_txn_id": txn_id,
        "related_txn_ids": [txn_id],
        "channel": norm_channel,
        "amount_inr": round(float(amount_inr), 2),
        "claimed_amount_inr": round(effective_claimed, 2),
        "merchant_name": merchant_name.strip(),
        "timestamp_ist": timestamp,
        "customer_claim": customer_claim.strip(),
        "evidence_files": saved_files,
        "is_synthetic": True,
        "is_custom": True,
    }
    saved_case = backend.save_user_case(user_id, case_record)
    return _enrich_case_summary(saved_case, user_store)


@app.post("/api/cases/{case_id}/evidences")
def attach_case_evidences(
    case_id: str,
    payload: AttachEvidenceRequest,
    current_user: dict[str, Any] = Depends(get_current_user),
    backend: StorageBackend = Depends(get_storage_backend),
) -> dict[str, Any]:
    """Attach one or more Evidence Vault files to an existing custom or baseline dispute case."""
    user_store = UserScopedStore(backend, str(current_user["user_id"]), scope="all")
    try:
        user_store.attach_evidences_to_case(case_id, payload.evidence_filenames)
    except KeyError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Case '{case_id}' not found.") from exc
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    return _build_case_detail(case_id, user_store)


@app.get("/api/cases/{case_id}")
def get_case_detail(
    case_id: str,
    current_user: dict[str, Any] = Depends(get_current_user),
    backend: StorageBackend = Depends(get_storage_backend),
) -> dict[str, Any]:
    """Return full case details, linked ledger txns, account history, triage, audit_log, and qa_history."""
    user_store = UserScopedStore(backend, str(current_user["user_id"]), scope="all")
    return _build_case_detail(case_id, user_store)


@app.post("/api/cases/{case_id}/triage", response_model=TriageResponse)
def triage_case(
    case_id: str,
    current_user: dict[str, Any] = Depends(get_current_user),
    backend: StorageBackend = Depends(get_storage_backend),
) -> TriageResponse:
    """Run the 3-stage Gemini 4 multi-model triage pipeline for a dispute case in the user's workspace."""
    user_store = UserScopedStore(backend, str(current_user["user_id"]), scope="all")
    if user_store.get_case(case_id) is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Case '{case_id}' not found.")
    try:
        return run_full_triage(case_id, data_store=user_store)  # type: ignore[arg-type]
    except GeminiServiceError as exc:
        logger.error("Gemini triage configuration/service error for %s: %s", case_id, exc)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc
    except Exception as exc:
        logger.exception("Unexpected Gemini triage error for %s", case_id)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Gemini triage failed ({type(exc).__name__}): {str(exc)[:300]}",
        ) from exc


@app.post("/api/cases/{case_id}/actions/approve")
def approve_action(
    case_id: str,
    payload: ApprovalRequest,
    current_user: dict[str, Any] = Depends(get_current_user),
    backend: StorageBackend = Depends(get_storage_backend),
) -> dict[str, Any]:
    """Approve or reject a proposed HITL action and persist both the updated state and IST audit entry."""
    user_store = UserScopedStore(backend, str(current_user["user_id"]), scope="all")
    if user_store.get_case(case_id) is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Case '{case_id}' not found.")

    latest_triage = user_store.get_triage_result(case_id)
    if not isinstance(latest_triage, TriageResponse):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Case '{case_id}' has not been triaged yet. Run triage before approving actions.",
        )

    target_action = next(
        (action for action in latest_triage.proposed_actions if action.action_id == payload.action_id),
        None,
    )
    if target_action is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Action '{payload.action_id}' not found on case '{case_id}'.",
        )

    if target_action.status != "pending_approval":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Action '{payload.action_id}' is already '{target_action.status}'.",
        )

    new_status = "approved" if payload.decision == "approve" else "rejected"
    target_action.status = new_status

    exec_details, case_brief = build_simulated_execution_details(
        target_action,
        decision=payload.decision,
        analyst_note=payload.analyst_note,
    )

    entry = AuditEntry(
        entry_id=f"AUD-{uuid.uuid4().hex[:8].upper()}",
        case_id=case_id,
        timestamp_ist=now_ist_iso(),
        actor=str(current_user.get("display_name") or "analyst"),
        action=target_action.tool_name,
        decision=new_status,
        details=exec_details,
        case_brief=case_brief,
    )
    user_store.append_audit_entry(case_id, entry)
    latest_triage.audit_entries.append(entry)
    user_store.save_triage_result(case_id, latest_triage)

    return {
        "case_id": case_id,
        "action": target_action.model_dump(),
        "audit_entry": entry.model_dump(),
    }


@app.post("/api/cases/{case_id}/qa", response_model=QAResponse)
def case_qa(
    case_id: str,
    payload: QARequest,
    current_user: dict[str, Any] = Depends(get_current_user),
    backend: StorageBackend = Depends(get_storage_backend),
) -> QAResponse:
    """Answer a grounded analyst question using gemini-helium and persist Q&A chat history."""
    user_store = UserScopedStore(backend, str(current_user["user_id"]), scope="all")
    if user_store.get_case(case_id) is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Case '{case_id}' not found.")

    user_q_ts = now_ist_iso()
    try:
        qa_res = run_case_qa(case_id, payload.question, data_store=user_store)  # type: ignore[arg-type]
    except GeminiServiceError as exc:
        logger.error("Gemini Q&A configuration/service error for %s: %s", case_id, exc)
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc
    except Exception as exc:
        logger.exception("Unexpected Gemini Q&A error for %s", case_id)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Gemini Q&A failed ({type(exc).__name__}): {str(exc)[:300]}",
        ) from exc

    ans_ts = now_ist_iso()
    user_store.append_qa_message(
        case_id,
        {
            "id": f"QA-USR-{uuid.uuid4().hex[:8].upper()}",
            "case_id": case_id,
            "role": "user",
            "text": payload.question.strip(),
            "model_used": None,
            "latency_ms": None,
            "timestamp": user_q_ts,
            "timestamp_ist": user_q_ts,
        },
    )
    user_store.append_qa_message(
        case_id,
        {
            "id": f"QA-AST-{uuid.uuid4().hex[:8].upper()}",
            "case_id": case_id,
            "role": "assistant",
            "text": qa_res.answer,
            "model_used": qa_res.model_used,
            "latency_ms": qa_res.latency_ms,
            "timestamp": ans_ts,
            "timestamp_ist": ans_ts,
        },
    )
    return qa_res
