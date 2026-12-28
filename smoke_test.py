"""In-process 3-tier workspace and live Gemini 4 smoke tests for FinGuard AI v2.0.

Usage:
    # Offline endpoint + SQLite persistence + Auth/Privacy + Studio + Isolation check:
    MOCK_MODE=1 python smoke_test.py

    # Live Gemini Interactions API check (Helium structured JSON + Neon availability probe):
    MOCK_MODE=0 python smoke_test.py --live-gemini

    # Full live hero verification (CASE-001, CASE-007, CASE-009 + Q&A + HITL approval):
    MOCK_MODE=0 python smoke_test.py --live-gemini --hero-cases
"""

from __future__ import annotations

import argparse
import base64
import json
import os
import shutil
import sys
import tempfile
from pathlib import Path
from typing import Any

from fastapi.testclient import TestClient
from google import genai
from pydantic import BaseModel, Field

import app.storage as storage_mod
from app.data_store import GROUND_TRUTH_FIELDS
from app.gemini_service import get_model_config, is_mock_mode
from app.main import app
from app.privacy_policy import PRIVACY_POLICY_VERSION
from app.storage import SQLiteLocalBackend, UserScopedStore, configure_sqlite_backend_for_tests

# Valid minimal 1x1 transparent PNG and minimal single-page PDF for evidence upload tests
MINIMAL_PNG_BYTES = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII="
)
MINIMAL_PDF_BYTES = (
    b"%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n"
    b"2 0 obj<</Type/Pages/Count 1/Kids[3 0 R]>>endobj\n"
    b"3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\n"
    b"xref\n0 4\n0000000000 65535 f \n0000000009 00000 n \n"
    b"0000000052 00000 n \n0000000101 00000 n \n"
    b"trailer<</Size 4/Root 1 0 R>>\nstartxref\n164\n%%EOF\n"
)


class _LiveProbeSchema(BaseModel):
    service: str = Field(..., description="Short service name")
    status: str = Field(..., description="Must be 'ok'")
    risk_band_example: str = Field(..., description="One of LOW, MEDIUM, HIGH")


def run_v2_workspace_and_studio_tests(backend: Any) -> TestClient:
    """Verify v2 Auth, Privacy Consent Gate, Data & Evidence Studio, Triage/Q&A persistence, and Isolation.

    Returns an authenticated demo TestClient for optional subsequent live hero tests.
    """
    anon = TestClient(app)
    user1 = TestClient(app)
    user2 = TestClient(app)

    print("[1/7] Checking public /health and /api/auth/privacy-policy ...")
    res_root = anon.get("/")
    assert res_root.status_code == 200 and "text/html" in res_root.headers["content-type"]

    res_health = anon.get("/health")
    assert res_health.status_code == 200, f"/health returned {res_health.status_code}: {res_health.text}"
    health = res_health.json()
    assert health["status"] == "ok"
    assert health["version"] == "2.0.0"
    assert health["db_backend"] == "sqlite"
    assert health["cases_loaded"] == 12
    assert health["evidence_files_loaded"] == 6
    assert health["transactions_loaded"] == 304
    assert health["model_routing"]["fast"] == "gemini-4-hydrogen"
    assert health["model_routing"]["primary"] == "gemini-helium"
    assert health["model_routing"]["orchestrator"] == "gemini-4-neon"

    res_pol = anon.get("/api/auth/privacy-policy")
    assert res_pol.status_code == 200, res_pol.text
    pol = res_pol.json()
    assert pol["version"] == PRIVACY_POLICY_VERSION
    assert len(pol["summary_points"]) >= 3
    assert len(pol["sections"]) == 4
    assert "Gemini AI" in pol["consent_checkbox_label"]

    # Unauthenticated /api/cases must return 401
    unauth_cases = anon.get("/api/cases")
    assert unauth_cases.status_code == 401, f"Expected 401 on unauth /api/cases, got {unauth_cases.status_code}"

    # Static baseline evidence remains publicly accessible; traversal blocked
    png_static = anon.get("/evidence/case001_receipt_tampered.png")
    assert png_static.status_code == 200 and png_static.headers["content-type"].startswith("image/png")
    pdf_static = anon.get("/evidence/case001_bank_statement.pdf")
    assert pdf_static.status_code == 200 and pdf_static.headers["content-type"].startswith("application/pdf")
    traversal = anon.get("/evidence/..%2F.env")
    assert traversal.status_code == 404
    print(f"  OK: /health v2.0.0 ({health['db_backend']}), privacy policy {pol['version']}, static evidence OK.")

    print("[2/7] Checking mandatory Privacy Policy consent gate on Signup, Login, and Demo ...")
    # Signup without consent -> 400
    bad_signup = user1.post(
        "/api/auth/signup",
        json={
            "email": "analyst1@finguard.test",
            "password": "StrongPassword123!",
            "display_name": "Asha Nair",
            "organization": "Deccan Bank Fraud Ops",
            "privacy_consent_accepted": False,
            "privacy_policy_version": PRIVACY_POLICY_VERSION,
        },
    )
    assert bad_signup.status_code == 400, f"Expected 400 without consent, got {bad_signup.status_code}"

    # Signup with consent -> 201
    ok_signup = user1.post(
        "/api/auth/signup",
        json={
            "email": "analyst1@finguard.test",
            "password": "StrongPassword123!",
            "display_name": "Asha Nair",
            "organization": "Deccan Bank Fraud Ops",
            "privacy_consent_accepted": True,
            "privacy_policy_version": PRIVACY_POLICY_VERSION,
        },
    )
    assert ok_signup.status_code == 201, ok_signup.text
    u1_auth = ok_signup.json()
    u1_token = u1_auth["access_token"]
    u1_id = u1_auth["user"]["user_id"]
    assert u1_auth["user"]["privacy_consent_accepted"] is True
    assert u1_auth["user"]["privacy_policy_version"] == PRIVACY_POLICY_VERSION

    # Duplicate email -> 409
    dup_signup = anon.post(
        "/api/auth/signup",
        json={
            "email": "ANALYST1@finguard.test",
            "password": "StrongPassword123!",
            "display_name": "Duplicate",
            "privacy_consent_accepted": True,
            "privacy_policy_version": PRIVACY_POLICY_VERSION,
        },
    )
    assert dup_signup.status_code == 409

    # Login wrong password -> 401; valid password -> 200
    bad_login = anon.post(
        "/api/auth/login",
        json={"email": "analyst1@finguard.test", "password": "WrongPassword999"},
    )
    assert bad_login.status_code == 401
    ok_login = user1.post(
        "/api/auth/login",
        json={"email": "analyst1@finguard.test", "password": "StrongPassword123!"},
    )
    assert ok_login.status_code == 200
    u1_token = ok_login.json()["access_token"]
    user1.headers["Authorization"] = f"Bearer {u1_token}"

    # Demo session without consent -> 400; with consent -> 201
    bad_demo = user2.post(
        "/api/auth/demo",
        json={"display_name": "Judge Demo", "privacy_consent_accepted": False},
    )
    assert bad_demo.status_code == 400
    ok_demo = user2.post(
        "/api/auth/demo",
        json={
            "display_name": "Judge Demo",
            "privacy_consent_accepted": True,
            "privacy_policy_version": PRIVACY_POLICY_VERSION,
        },
    )
    assert ok_demo.status_code == 201, ok_demo.text
    u2_token = ok_demo.json()["access_token"]
    user2.headers["Authorization"] = f"Bearer {u2_token}"

    me1 = user1.get("/api/auth/me")
    assert me1.status_code == 200
    stats1 = me1.json()["workspace_stats"]
    assert stats1["baseline_cases"] == 12
    assert stats1["baseline_transactions"] == 304
    assert stats1["custom_cases"] == 0

    # Verify anti-leakage on UserScopedStore
    u1_store = UserScopedStore(backend, u1_id)
    safe_case001 = u1_store.get_prompt_safe_case("CASE-001")
    assert safe_case001 is not None
    assert not GROUND_TRUTH_FIELDS.intersection(safe_case001.keys())
    print("  OK: Consent gate enforced (400), signup/login/demo/me verified, anti-leakage clean.")

    print("[3/7] Checking CSV/JSON templates, bulk CSV import, and live transaction creation ...")
    tpl_csv = user1.get("/api/transactions/templates/csv")
    assert tpl_csv.status_code == 200
    assert "text/csv" in tpl_csv.headers["content-type"]
    assert "attachment" in tpl_csv.headers.get("content-disposition", "")
    assert "TXN-TPL-9001" in tpl_csv.text

    tpl_json = user1.get("/api/transactions/templates/json")
    assert tpl_json.status_code == 200
    tpl_json_data = tpl_json.json()
    assert len(tpl_json_data["transactions"]) == 5

    # Bulk upload CSV template into User 1's ledger
    up_csv = user1.post(
        "/api/transactions/upload",
        files={"file": ("test_batch.csv", tpl_csv.content, "text/csv")},
    )
    assert up_csv.status_code == 201, up_csv.text
    up_csv_data = up_csv.json()
    assert up_csv_data["imported_count"] == 5
    assert up_csv_data["skipped_count"] == 0

    # Single real-time transaction creation
    live_txn_res = user1.post(
        "/api/transactions",
        json={
            "txn_id": "TXN-LIVE-7701",
            "account_id": "ACC-2040",
            "account_holder": "Kavita Menon",
            "segment": "Retail",
            "amount_inr": 6400.0,
            "channel": "CARD_POS",
            "merchant_name": "Jubilee Electronics Studio",
            "mcc": "5732",
            "mcc_category": "Electronics Stores",
            "city": "Hyderabad",
            "status": "SETTLED",
        },
    )
    assert live_txn_res.status_code == 201, live_txn_res.text
    live_txn = live_txn_res.json()["transaction"]
    assert live_txn["txn_id"] == "TXN-LIVE-7701"
    assert live_txn["is_custom"] is True

    u1_custom_txns = user1.get("/api/transactions?scope=custom")
    assert u1_custom_txns.status_code == 200
    assert u1_custom_txns.json()["total_matching"] == 6

    # Verify JSON bulk upload with partial invalid row reporting
    mixed_json = json.dumps(
        [
            {
                "txn_id": "TXN-JSON-8801",
                "account_id": "ACC-2040",
                "account_holder": "Kavita Menon",
                "amount_inr": 1950.0,
                "channel": "UPI",
                "merchant_name": "Metro Fresh Mart",
            },
            {
                "account_id": "ACC-2040",
                "account_holder": "Kavita Menon",
                "amount_inr": -50.0,
                "channel": "UPI",
                "merchant_name": "Invalid Negative Row",
            },
        ]
    ).encode("utf-8")
    up_json = user1.post(
        "/api/transactions/upload",
        files={"file": ("mixed.json", mixed_json, "application/json")},
    )
    assert up_json.status_code == 201, up_json.text
    assert up_json.json()["imported_count"] == 1
    assert up_json.json()["skipped_count"] == 1
    assert len(up_json.json()["errors"]) == 1
    print("  OK: CSV/JSON templates downloaded, 5 CSV + 1 JSON rows imported + 1 live transaction created.")

    print("[4/7] Checking multi-file Evidence Vault upload and token/unauthorized access controls ...")
    # Invalid extension rejected
    bad_ev = user1.post(
        "/api/evidences/upload",
        data={"doc_type": "Malware Test"},
        files=[("files", ("exploit.exe", b"bad", "application/octet-stream"))],
    )
    assert bad_ev.status_code == 400

    # Multi-file upload (1 PNG + 1 PDF)
    ok_ev = user1.post(
        "/api/evidences/upload",
        data={"doc_type": "Receipt / Invoice", "notes": "Tampered invoice + statement"},
        files=[
            ("files", ("jubilee_receipt_altered.png", MINIMAL_PNG_BYTES, "image/png")),
            ("files", ("kavita_card_statement.pdf", MINIMAL_PDF_BYTES, "application/pdf")),
        ],
    )
    assert ok_ev.status_code == 201, ok_ev.text
    ev_payload = ok_ev.json()
    assert ev_payload["uploaded_count"] == 2
    ev_png_name = ev_payload["evidences"][0]["filename"]
    ev_pdf_name = ev_payload["evidences"][1]["filename"]

    # Unauthenticated access to custom evidence -> 401
    anon_custom_ev = anon.get(f"/evidence/{ev_png_name}")
    assert anon_custom_ev.status_code == 401, f"Expected 401 for unauth custom evidence, got {anon_custom_ev.status_code}"

    # Token query param access (?token=...) -> 200
    tok_ev = anon.get(f"/evidence/{ev_png_name}?token={u1_token}")
    assert tok_ev.status_code == 200 and tok_ev.headers["content-type"].startswith("image/png")

    # User 2 trying to read User 1's custom evidence -> 404 (isolated!)
    u2_cross_ev = user2.get(f"/evidence/{ev_png_name}")
    assert u2_cross_ev.status_code == 404
    print(f"  OK: Uploaded {ev_png_name} & {ev_pdf_name}; ?token= works; unauth=401 & cross-tenant=404.")

    print("[5/7] Creating ledger-linked dispute case, attaching 2nd evidence, triage, HITL & Q&A ...")
    create_case_res = user1.post(
        "/api/cases",
        json={
            "title": "Altered Electronics Receipt Claim — Jubilee Studio",
            "primary_txn_id": "TXN-LIVE-7701",
            "related_txn_ids": ["TXN-TPL-9001"],
            "claimed_amount_inr": 64000.0,
            "customer_claim": "Customer submitted an invoice claiming INR 64,000 was billed instead of INR 6,400.",
            "evidence_filenames": [ev_png_name],
        },
    )
    assert create_case_res.status_code == 201, create_case_res.text
    custom_case = create_case_res.json()
    custom_case_id = custom_case["case_id"]
    assert custom_case["is_custom"] is True
    assert custom_case["account_id"] == "ACC-2040"
    assert custom_case["amount_inr"] == 6400.0
    assert custom_case["claimed_amount_inr"] == 64000.0
    assert ev_png_name in custom_case["evidence_files"]

    # Attach 2nd evidence file onto the custom case
    attach_res = user1.post(
        f"/api/cases/{custom_case_id}/evidences",
        json={"evidence_filenames": [ev_pdf_name]},
    )
    assert attach_res.status_code == 200, attach_res.text
    attached_detail = attach_res.json()
    assert ev_png_name in attached_detail["evidence_files"]
    assert ev_pdf_name in attached_detail["evidence_files"]

    # Also verify backward-compatible multipart POST /api/cases/upload-custom
    legacy_up = user1.post(
        "/api/cases/upload-custom",
        data={
            "title": "Quick Upload Card Dispute",
            "account_holder": "Kavita Menon",
            "segment": "Retail",
            "channel": "CARD_ECOM",
            "amount_inr": "2999",
            "claimed_amount_inr": "2999",
            "merchant_name": "QuickMart Online",
            "customer_claim": "Unrecognized e-commerce charge.",
        },
        files={"file": ("quick_receipt.png", MINIMAL_PNG_BYTES, "image/png")},
    )
    assert legacy_up.status_code == 201, legacy_up.text
    assert legacy_up.json()["is_custom"] is True

    # Also test attaching custom evidence onto baseline CASE-002 (per-user override)
    override_res = user1.post(
        "/api/cases/CASE-002/evidences",
        json={"evidence_filenames": [ev_pdf_name]},
    )
    assert override_res.status_code == 200
    assert ev_pdf_name in override_res.json()["evidence_files"]

    # Run triage + HITL approve + Q&A in MOCK_MODE (or skip mock assertions if live mode)
    if is_mock_mode():
        tri_res = user1.post(f"/api/cases/{custom_case_id}/triage")
        assert tri_res.status_code == 200, tri_res.text
        tri_data = tri_res.json()
        assert tri_data["assessment"]["band"] == "HIGH"
        assert len(tri_data["proposed_actions"]) >= 1
        act_id = tri_data["proposed_actions"][0]["action_id"]

        appr_res = user1.post(
            f"/api/cases/{custom_case_id}/actions/approve",
            json={"action_id": act_id, "decision": "approve", "analyst_note": "Confirmed 10x discrepancy"},
        )
        assert appr_res.status_code == 200, appr_res.text
        assert appr_res.json()["action"]["status"] == "approved"

        qa_res = user1.post(
            f"/api/cases/{custom_case_id}/qa",
            json={"question": "Compare the ledger amount and claimed amount on this dispute."},
        )
        assert qa_res.status_code == 200, qa_res.text

        # Reload case detail and verify latest_triage, audit_log, and qa_history persisted!
        reloaded = user1.get(f"/api/cases/{custom_case_id}")
        assert reloaded.status_code == 200
        r_detail = reloaded.json()
        assert r_detail["triage_status"] == "triaged"
        assert r_detail["latest_triage"]["proposed_actions"][0]["status"] == "approved"
        assert len(r_detail["audit_log"]) == 1
        assert len(r_detail["qa_history"]) == 2
        assert r_detail["qa_history"][0]["role"] == "user"
        assert r_detail["qa_history"][1]["role"] == "assistant"
        assert "timestamp" in r_detail["qa_history"][1]

        # Also check baseline LOW-risk auto_resolve on CASE-007
        t7 = user1.post("/api/cases/CASE-007/triage")
        assert t7.status_code == 200
        assert t7.json()["assessment"]["band"] == "LOW"
    print(f"  OK: Custom case {custom_case_id} created, evidence attached, state persisted.")

    print("[6/7] Verifying strict multi-user workspace isolation (User 2 vs User 1) ...")
    u2_custom_cases = user2.get("/api/cases?scope=custom").json()
    assert u2_custom_cases["count"] == 0, f"User 2 saw User 1 custom cases: {u2_custom_cases}"

    u2_custom_txns = user2.get("/api/transactions?scope=custom").json()
    assert u2_custom_txns["total_matching"] == 0

    u2_custom_ev = user2.get("/api/evidences?scope=custom").json()
    assert u2_custom_ev["count"] == 0

    # User 2's CASE-002 must NOT have User 1's case override evidence, and CASE-007 must still be pending!
    u2_case002 = user2.get("/api/cases/CASE-002").json()
    assert u2_case002["evidence_files"] == []
    u2_case007 = user2.get("/api/cases/CASE-007").json()
    assert u2_case007["triage_status"] == "pending"
    print("  OK: Zero cross-user leakage across cases, overrides, transactions, evidences, and triage runs.")

    print("[7/7] Verifying POST /api/workspace/reset cleans User 1 custom artifacts ...")
    reset_res = user1.post("/api/workspace/reset")
    assert reset_res.status_code == 200, reset_res.text
    reset_data = reset_res.json()
    assert reset_data["status"] == "reset"
    assert reset_data["deleted"]["transactions"] == 8
    assert reset_data["deleted"]["evidences"] == 3
    assert reset_data["deleted"]["cases"] == 2

    me1_after = user1.get("/api/auth/me").json()["workspace_stats"]
    assert me1_after["custom_cases"] == 0
    assert me1_after["custom_transactions"] == 0
    assert me1_after["custom_evidences"] == 0
    assert me1_after["baseline_cases"] == 12

    logout_res = user1.post("/api/auth/logout")
    assert logout_res.status_code == 200 and logout_res.json()["status"] == "logged_out"
    print("  OK: Workspace reset & logout verified while keeping 12 baseline cases intact.")

    return user2


def run_readonly_container_fallback_test(tmp_root: Path) -> None:
    """Verify read-only BASE_DIR / UPLOADS_DIR falls back cleanly to /tmp/finguard_v2 without PermissionError."""
    print("[CONTAINER] Checking read-only BASE_DIR -> /tmp fallback for non-root containers ...")
    ro_app_dir = tmp_root / "ro_app"
    ro_uploads_existing = ro_app_dir / "uploads"
    ro_uploads_existing.mkdir(parents=True, exist_ok=True)
    ro_uploads_existing.chmod(0o555)
    ro_app_dir.chmod(0o555)

    orig_base = storage_mod.BASE_DIR
    orig_uploads = storage_mod.UPLOADS_DIR
    orig_env_db = os.environ.pop("SQLITE_DB_PATH", None)
    orig_env_up = os.environ.pop("FINGUARD_UPLOADS_DIR", None)
    fallback_root = (Path(tempfile.gettempdir()) / "finguard_v2").resolve()

    ro_backend = None
    try:
        storage_mod.BASE_DIR = ro_app_dir
        storage_mod.UPLOADS_DIR = ro_uploads_existing

        ro_backend = SQLiteLocalBackend()
        assert ro_backend.db_path.resolve().is_relative_to(fallback_root), (
            f"Expected db_path under {fallback_root}, got {ro_backend.db_path}"
        )
        assert ro_backend.uploads_dir.resolve().is_relative_to(fallback_root), (
            f"Expected uploads_dir under {fallback_root}, got {ro_backend.uploads_dir}"
        )
        ev_meta = ro_backend.save_user_evidence(
            "USR-RO-TEST",
            original_name="readonly_fallback_probe.png",
            raw_bytes=MINIMAL_PNG_BYTES,
        )
        read_back = ro_backend.read_user_evidence_bytes("USR-RO-TEST", ev_meta["filename"])
        assert read_back is not None and read_back[0] == MINIMAL_PNG_BYTES
        print(f"  OK: Read-only /app fell back to {ro_backend.db_path} & {ro_backend.uploads_dir}.")
    finally:
        if ro_backend is not None:
            ro_backend.close()
        storage_mod.BASE_DIR = orig_base
        storage_mod.UPLOADS_DIR = orig_uploads
        if orig_env_db is not None:
            os.environ["SQLITE_DB_PATH"] = orig_env_db
        if orig_env_up is not None:
            os.environ["FINGUARD_UPLOADS_DIR"] = orig_env_up
        ro_app_dir.chmod(0o755)
        ro_uploads_existing.chmod(0o755)
        shutil.rmtree(fallback_root, ignore_errors=True)


def run_live_gemini_probes() -> None:
    """Verify real Gemini Interactions API structured JSON on gemini-helium + probe gemini-4-neon."""
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key:
        raise RuntimeError("GEMINI_API_KEY must be set in the environment for --live-gemini.")

    models = get_model_config()
    # Unified SDK only (google-genai >= 3.8.0); never use legacy google-generativeai.
    genai_client = genai.Client(api_key=api_key)

    print(f"\n[LIVE 1/2] Probing structured JSON on {models['primary']} (Interactions API v1) ...")
    helium_it = genai_client.interactions.create(
        model=models["primary"],
        input="Return JSON with service='FinGuard AI', status='ok', and risk_band_example='HIGH'.",
        response_format={
            "type": "text",
            "mime_type": "application/json",
            "schema": _LiveProbeSchema.model_json_schema(),
        },
        generation_config={"thinking_level": "low", "max_output_tokens": 32_768},
    )
    parsed = _LiveProbeSchema.model_validate_json(helium_it.output_text or "")
    assert parsed.status.lower() == "ok"
    print(f"  OK ({models['primary']}): {parsed.model_dump()}")

    print(f"[LIVE 2/2] Probing orchestrator availability on {models['orchestrator']} ...")
    try:
        neon_it = genai_client.interactions.create(
            model=models["orchestrator"],
            input="Reply with exactly: NEON_READY",
            generation_config={"thinking_level": "low", "max_output_tokens": 32_768},
        )
        print(f"  OK ({models['orchestrator']} AVAILABLE): {(neon_it.output_text or '').strip()[:80]}")
    except Exception as exc:
        print(
            f"  NOTE ({models['orchestrator']} UNAVAILABLE — fallback to {models['primary']} will activate): "
            f"{type(exc).__name__}: {str(exc)[:200]}"
        )


def _print_case_summary(label: str, payload: dict[str, Any]) -> None:
    assessment = payload["assessment"]
    pretriage = payload["pretriage"]
    actions = [(a["tool_name"], a["status"], a["requires_approval"]) for a in payload["proposed_actions"]]
    findings = [
        (f["file"], f["status"], f.get("ledger_value"), f.get("evidence_value"))
        for f in assessment["evidence_findings"]
    ]
    rules = [(s["rule_id"], s["score_impact"]) for s in assessment["signals"]]
    print(f"\n=== {label} ===")
    print(
        f"  Pre-triage: {pretriage['likely_fraud_pattern']} | "
        f"priority={pretriage['priority']} | conf={pretriage['confidence']}"
    )
    print(
        f"  Assessment: score={assessment['score']} | "
        f"band={assessment['band']} | rec={assessment['recommended_action']}"
    )
    print(f"  Signals:    {rules}")
    print(f"  Evidence:   {findings}")
    print(f"  Actions:    {actions}")
    print(f"  Models:     {json.dumps(payload['models_used'])}")
    print(f"  Latency ms: {json.dumps(payload['latency_ms'])}")


def run_live_hero_cases(client: TestClient) -> None:
    """Run live 3-stage triage verification on CASE-001, CASE-007, CASE-009, Q&A, and HITL approval."""
    if is_mock_mode():
        raise RuntimeError("--hero-cases requires MOCK_MODE=0 (live Gemini calls).")

    print("\n[HERO 1/4] Live triage on CASE-001 (Tampered Receipt + PDF Statement) ...")
    r1 = client.post("/api/cases/CASE-001/triage")
    assert r1.status_code == 200, f"CASE-001 triage failed ({r1.status_code}): {r1.text}"
    d1 = r1.json()
    _print_case_summary("CASE-001", d1)
    assert d1["mock_mode"] is False
    assert d1["assessment"]["band"] == "HIGH"
    assert any(f["status"] == "TAMPERED" for f in d1["assessment"]["evidence_findings"])
    assert any(s["rule_id"] == "RULE-EVID-01" for s in d1["assessment"]["signals"])
    assert any(a["tool_name"] == "escalate_to_analyst" for a in d1["proposed_actions"])

    esc_action = next(a for a in d1["proposed_actions"] if a["tool_name"] == "escalate_to_analyst")
    appr = client.post(
        "/api/cases/CASE-001/actions/approve",
        json={"action_id": esc_action["action_id"], "decision": "approve", "analyst_note": "Verified tampered total."},
    )
    assert appr.status_code == 200, appr.text
    print(f"  HITL Approve OK: {appr.json()['audit_entry']['entry_id']} @ {appr.json()['audit_entry']['timestamp_ist']}")

    print("\n[HERO 2/4] Live triage on CASE-007 (Legitimate Hotel Travel False Positive) ...")
    r7 = client.post("/api/cases/CASE-007/triage")
    assert r7.status_code == 200, f"CASE-007 triage failed ({r7.status_code}): {r7.text}"
    d7 = r7.json()
    _print_case_summary("CASE-007", d7)
    assert d7["assessment"]["band"] == "LOW"
    assert d7["assessment"]["score"] <= 25
    assert any(s["rule_id"] == "RULE-FP-01" for s in d7["assessment"]["signals"])
    assert any(a["tool_name"] == "auto_resolve" and a["status"] == "auto_executed" for a in d7["proposed_actions"])

    print("\n[HERO 3/4] Live triage on CASE-009 (UPI Collect Request Phishing) ...")
    r9 = client.post("/api/cases/CASE-009/triage")
    assert r9.status_code == 200, f"CASE-009 triage failed ({r9.status_code}): {r9.text}"
    d9 = r9.json()
    _print_case_summary("CASE-009", d9)
    assert d9["assessment"]["band"] == "HIGH"
    assert any(f["status"] == "PHISHING_INDICATOR" for f in d9["assessment"]["evidence_findings"])
    assert any(s["rule_id"] == "RULE-UPI-01" for s in d9["assessment"]["signals"])
    assert any(a["tool_name"] == "initiate_chargeback" for a in d9["proposed_actions"])

    print("\n[HERO 4/4] Live grounded Q&A on CASE-001 ...")
    qa = client.post(
        "/api/cases/CASE-001/qa",
        json={"question": "Compare the receipt evidence against the bank ledger"},
    )
    assert qa.status_code == 200, f"CASE-001 Q&A failed ({qa.status_code}): {qa.text}"
    qa_data = qa.json()
    print(f"  Q&A model_used: {qa_data['model_used']} ({qa_data['latency_ms']} ms)")
    print(f"  Q&A answer:\n{qa_data['answer']}\n")
    ans = qa_data["answer"]
    assert "4,850" in ans or "4850" in ans, "Q&A answer missing ledger amount INR 4,850"
    assert "48,500" in ans or "48500" in ans, "Q&A answer missing claimed amount INR 48,500"
    assert "TXN-20001" in ans, "Q&A answer missing TXN-20001"

    case_detail = client.get("/api/cases/CASE-001").json()
    assert len(case_detail["qa_history"]) >= 2, "Expected persisted qa_history on CASE-001"


def main() -> int:
    parser = argparse.ArgumentParser(description="FinGuard AI v2.0 smoke test suite")
    parser.add_argument(
        "--live-gemini",
        action="store_true",
        help="Run live Gemini Interactions API probe on gemini-helium and availability probe on gemini-4-neon.",
    )
    parser.add_argument(
        "--hero-cases",
        action="store_true",
        help="Run full live 3-stage triage on CASE-001, CASE-007, CASE-009 plus CASE-001 Q&A and HITL approval.",
    )
    args = parser.parse_args()

    with tempfile.TemporaryDirectory(prefix="finguard_v2_smoke_") as tmp_dir:
        tmp_root = Path(tmp_dir)
        backend = configure_sqlite_backend_for_tests(
            db_path=tmp_root / "test_finguard_v2.db",
            uploads_dir=tmp_root / "uploads",
        )
        try:
            demo_client = run_v2_workspace_and_studio_tests(backend)
            run_readonly_container_fallback_test(tmp_root)

            if args.live_gemini:
                run_live_gemini_probes()

            if args.hero_cases:
                run_live_hero_cases(demo_client)
        finally:
            backend.close()

    print("\nALL REQUESTED V2 SMOKE TESTS PASSED.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
