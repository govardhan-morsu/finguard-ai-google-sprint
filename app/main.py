"""FastAPI application skeleton for FinGuard AI (Phase 1)."""

from __future__ import annotations

import mimetypes
import os
from pathlib import Path
from typing import Any, Optional

from fastapi import FastAPI, File, Form, HTTPException, Query, UploadFile, status
from fastapi.responses import FileResponse, HTMLResponse

from .data_store import ALLOWED_UPLOAD_EXTENSIONS, APP_DIR, BASE_DIR, store
from .schemas import ApprovalRequest, QARequest

FRONTEND_DIST_DIR = BASE_DIR / "frontend" / "dist"
STATIC_DIR = APP_DIR / "static"
MAX_UPLOAD_BYTES = 10 * 1024 * 1024  # 10 MB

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

DEFAULT_MODEL_FAST = "gemini-4-hydrogen"
DEFAULT_MODEL_PRIMARY = "gemini-helium"
DEFAULT_MODEL_ORCHESTRATOR = "gemini-4-neon"

app = FastAPI(
    title="FinGuard AI",
    description="Autonomous multimodal fraud-triage and risk-modeling agent powered by Gemini 4.",
    version="0.1.0",
)


def is_mock_mode() -> bool:
    """Parse MOCK_MODE from environment (defaults to False / '0')."""
    return os.environ.get("MOCK_MODE", "0").strip().lower() in {"1", "true", "yes", "on"}


def has_gemini_api_key() -> bool:
    """Return True if GEMINI_API_KEY is present in the environment without exposing its value."""
    return bool(os.environ.get("GEMINI_API_KEY", "").strip())


def get_model_routing() -> dict[str, str]:
    """Return verified Gemini 4 model routing configuration from environment or defaults."""
    return {
        "fast": os.environ.get("GEMINI_MODEL_FAST", DEFAULT_MODEL_FAST).strip() or DEFAULT_MODEL_FAST,
        "primary": os.environ.get("GEMINI_MODEL_PRIMARY", DEFAULT_MODEL_PRIMARY).strip() or DEFAULT_MODEL_PRIMARY,
        "orchestrator": (
            os.environ.get("GEMINI_MODEL_ORCHESTRATOR", DEFAULT_MODEL_ORCHESTRATOR).strip()
            or DEFAULT_MODEL_ORCHESTRATOR
        ),
    }


def _serialize_model(value: Any) -> Any:
    """Convert Pydantic v2 models to plain dicts while leaving dicts/lists untouched."""
    if hasattr(value, "model_dump"):
        return value.model_dump()
    if isinstance(value, list):
        return [_serialize_model(item) for item in value]
    return value


def _extract_triage_summary(case_id: str) -> tuple[str, Optional[int], Optional[str]]:
    """Return (triage_status, latest_score, latest_band) from stored triage state."""
    latest = store.get_triage_result(case_id)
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


def _enrich_case_summary(case: dict[str, Any]) -> dict[str, Any]:
    """Add evidence URLs and current triage status metadata to a case summary dict."""
    case_id = case["case_id"]
    triage_status, latest_score, latest_band = _extract_triage_summary(case_id)
    enriched = dict(case)
    enriched["evidence_urls"] = store.get_evidence_urls(case.get("evidence_files", []))
    enriched["triage_status"] = triage_status
    enriched["latest_score"] = latest_score
    enriched["latest_band"] = latest_band
    return enriched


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


@app.get("/", response_class=HTMLResponse)
def serve_root() -> Any:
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
  <title>FinGuard AI — Backend Ready</title>
  <style>
    body {{ font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; margin: 2.5rem auto; max-width: 720px; padding: 0 1.25rem; color: #0f172a; line-height: 1.6; }}
    code {{ background: #f1f5f9; padding: 0.15rem 0.4rem; border-radius: 4px; }}
    a {{ color: #2563eb; text-decoration: none; }}
    a:hover {{ text-decoration: underline; }}
    .card {{ border: 1px solid #e2e8f0; border-radius: 10px; padding: 1.25rem 1.5rem; background: #f8fafc; }}
  </style>
</head>
<body>
  <h1>FinGuard AI</h1>
  <div class="card">
    <p>FastAPI backend skeleton is running. Analyst dashboard UI (<code>frontend/dist/index.html</code> or <code>app/static/index.html</code>) will be served here once built.</p>
    <ul>
      <li><a href="/health">/health</a> — service health &amp; Gemini 4 model routing</li>
      <li><a href="/api/cases">/api/cases</a> — synthetic dispute queue ({store.cases_count} cases)</li>
      <li><a href="/api/cases/CASE-001">/api/cases/CASE-001</a> — hero multimodal tampered-receipt case</li>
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


@app.get("/health")
def health_check() -> dict[str, Any]:
    """Return runtime health, Gemini routing config, and loaded dataset counts."""
    return {
        "status": "ok",
        "mock_mode": is_mock_mode(),
        "has_gemini_api_key": has_gemini_api_key(),
        "model_routing": get_model_routing(),
        "cases_loaded": store.cases_count,
        "evidence_files_loaded": store.static_evidence_count,
        "transactions_loaded": store.transactions_count,
    }


@app.get("/api/cases")
def list_cases(
    channel: Optional[str] = Query(default=None, description="Filter by channel (e.g., UPI, CARD_POS, CARD_ECOM, NEFT)."),
    segment: Optional[str] = Query(default=None, description="Filter by account segment (Retail, SME)."),
    with_evidence: Optional[bool] = Query(default=None, description="Filter by whether evidence files are attached."),
    search: Optional[str] = Query(default=None, description="Case-insensitive text search across case metadata."),
) -> dict[str, Any]:
    """Return all dispute cases with optional query filters and triage status."""
    cases = store.list_cases()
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
        filtered.append(_enrich_case_summary(case))

    return {"count": len(filtered), "cases": filtered}


@app.get("/api/cases/{case_id}")
def get_case_detail(case_id: str) -> dict[str, Any]:
    """Return full case details, linked ledger transactions, account history, evidence URLs, and runtime state."""
    case = store.get_case(case_id)
    if case is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Case '{case_id}' not found.")

    primary_txn_id = case.get("primary_txn_id")
    related_txn_ids = list(case.get("related_txn_ids") or [])
    account_id = str(case.get("account_id") or "")

    primary_txn = store.get_transaction(primary_txn_id) if primary_txn_id else None
    related_txns = store.get_transactions_by_ids(related_txn_ids)
    recent_account_txns = store.get_recent_account_transactions(account_id, limit=10) if account_id else []

    detail = _enrich_case_summary(case)
    detail["primary_transaction"] = primary_txn
    detail["related_transactions"] = related_txns
    detail["recent_account_transactions"] = recent_account_txns
    detail["latest_triage"] = _serialize_model(store.get_triage_result(case_id))
    detail["audit_log"] = _serialize_model(store.get_audit_log(case_id))
    return detail


@app.get("/evidence/{filename}")
def get_evidence_file(filename: str) -> FileResponse:
    """Serve static or uploaded PNG/JPG/PDF evidence files safely with the correct MIME type."""
    resolved = store.resolve_evidence_path(filename)
    if resolved is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Evidence file not found.")

    ext = resolved.suffix.lower()
    media_type = MEDIA_TYPE_MAP.get(ext) or mimetypes.guess_type(resolved.name)[0] or "application/octet-stream"
    return FileResponse(path=resolved, media_type=media_type)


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
) -> dict[str, Any]:
    """Create a custom synthetic dispute case with an optional PNG/JPG/PDF evidence upload."""
    evidence_filename: Optional[str] = None
    evidence_bytes: Optional[bytes] = None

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
        evidence_filename = file.filename
        evidence_bytes = raw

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

    try:
        created_case = store.add_custom_case(
            title=title,
            account_holder=account_holder,
            segment=segment,
            channel=channel,
            amount_inr=amount_inr,
            claimed_amount_inr=parsed_claimed,
            merchant_name=merchant_name,
            customer_claim=customer_claim,
            evidence_filename=evidence_filename,
            evidence_bytes=evidence_bytes,
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    return _enrich_case_summary(created_case)


@app.post("/api/cases/{case_id}/triage")
def triage_case_stub(case_id: str) -> dict[str, Any]:
    """Phase 2 stub for multi-model Gemini triage."""
    if store.get_case(case_id) is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Case '{case_id}' not found.")
    raise HTTPException(
        status_code=status.HTTP_501_NOT_IMPLEMENTED,
        detail="Multi-model Gemini triage is implemented in Phase 2 (gemini_service.py).",
    )


@app.post("/api/cases/{case_id}/actions/approve")
def approve_action_stub(case_id: str, payload: ApprovalRequest) -> dict[str, Any]:
    """Phase 2 stub for HITL action approval/rejection."""
    if store.get_case(case_id) is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Case '{case_id}' not found.")
    raise HTTPException(
        status_code=status.HTTP_501_NOT_IMPLEMENTED,
        detail=f"HITL action approval for '{payload.action_id}' is implemented in Phase 2.",
    )


@app.post("/api/cases/{case_id}/qa")
def case_qa_stub(case_id: str, payload: QARequest) -> dict[str, Any]:
    """Phase 2 stub for grounded analyst Q&A copilot."""
    if store.get_case(case_id) is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Case '{case_id}' not found.")
    raise HTTPException(
        status_code=status.HTTP_501_NOT_IMPLEMENTED,
        detail="Grounded Gemini Q&A copilot is implemented in Phase 2 (gemini_service.py).",
    )
