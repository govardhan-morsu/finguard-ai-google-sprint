"""In-process and live Gemini 4 smoke tests for FinGuard AI.

Usage:
    # Offline endpoint + mock triage/HITL/Q&A check:
    MOCK_MODE=1 python smoke_test.py

    # Live Gemini Interactions API check (Helium structured JSON + Neon availability probe):
    MOCK_MODE=0 python smoke_test.py --live-gemini

    # Full Phase 2 hero verification (CASE-001, CASE-007, CASE-009 + Q&A + HITL approval):
    MOCK_MODE=0 python smoke_test.py --live-gemini --hero-cases
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from typing import Any

from fastapi.testclient import TestClient
from google import genai
from pydantic import BaseModel, Field

from app.data_store import GROUND_TRUTH_FIELDS, store
from app.gemini_service import get_model_config, is_mock_mode
from app.main import app


class _LiveProbeSchema(BaseModel):
    service: str = Field(..., description="Short service name")
    status: str = Field(..., description="Must be 'ok'")
    risk_band_example: str = Field(..., description="One of LOW, MEDIUM, HIGH")


def run_core_endpoint_tests(client: TestClient) -> None:
    """Verify core Phase 1/2 FastAPI endpoints, evidence serving, anti-leakage, and upload validation."""
    print("[1/4] Checking /health ...")
    res = client.get("/health")
    assert res.status_code == 200, f"/health returned {res.status_code}: {res.text}"
    health = res.json()
    assert health["status"] == "ok"
    assert health["cases_loaded"] >= 12
    assert health["evidence_files_loaded"] == 6
    assert health["model_routing"]["fast"] == "gemini-4-hydrogen"
    assert health["model_routing"]["primary"] == "gemini-helium"
    assert health["model_routing"]["orchestrator"] == "gemini-4-neon"
    print(f"  OK: {json.dumps(health)}")

    print("[2/4] Checking /api/cases and /api/cases/CASE-001 ...")
    res = client.get("/api/cases")
    assert res.status_code == 200
    cases_payload = res.json()
    assert cases_payload["count"] >= 12

    res = client.get("/api/cases/CASE-001")
    assert res.status_code == 200
    detail = res.json()
    assert detail["case_id"] == "CASE-001"
    assert len(detail["recent_account_transactions"]) > 0
    assert "/evidence/case001_receipt_tampered.png" in detail["evidence_urls"]
    assert "/evidence/case001_bank_statement.pdf" in detail["evidence_urls"]

    # Anti-leakage check: prompt-safe case must never include ground-truth keys
    prompt_safe = store.get_prompt_safe_case("CASE-001")
    assert prompt_safe is not None
    leaked = GROUND_TRUTH_FIELDS.intersection(prompt_safe.keys())
    assert not leaked, f"Ground-truth fields leaked into prompt-safe case: {leaked}"
    print("  OK: 12 cases loaded, CASE-001 detail valid, anti-leakage verified.")

    print("[3/4] Checking /evidence/* MIME types and traversal protection ...")
    png_res = client.get("/evidence/case001_receipt_tampered.png")
    assert png_res.status_code == 200 and png_res.headers["content-type"].startswith("image/png")
    pdf_res = client.get("/evidence/case001_bank_statement.pdf")
    assert pdf_res.status_code == 200 and pdf_res.headers["content-type"].startswith("application/pdf")
    bad_res = client.get("/evidence/..%2F.env")
    assert bad_res.status_code == 404
    print("  OK: PNG/PDF served with proper MIME types; path traversal blocked.")

    print("[4/4] Checking /api/cases/upload-custom validation ...")
    bad_upload = client.post(
        "/api/cases/upload-custom",
        data={
            "title": "Invalid Ext Test",
            "account_holder": "Test User",
            "segment": "Retail",
            "channel": "CARD_POS",
            "amount_inr": "1000",
            "merchant_name": "Test Merchant",
            "customer_claim": "Test claim",
        },
        files={"file": ("payload.exe", b"not-allowed", "application/octet-stream")},
    )
    assert bad_upload.status_code == 400, f"Expected 400 for .exe upload, got {bad_upload.status_code}"
    print("  OK: Unsupported upload extension rejected with HTTP 400.")


def run_mock_workflow_tests(client: TestClient) -> None:
    """Exercise offline MOCK_MODE=1 triage, HITL approval, auto_resolve, and Q&A endpoints."""
    print("[MOCK] Running offline triage, HITL approval, auto_resolve, and Q&A checks ...")
    t1 = client.post("/api/cases/CASE-001/triage")
    assert t1.status_code == 200, t1.text
    d1 = t1.json()
    assert d1["mock_mode"] is True
    assert d1["assessment"]["band"] == "HIGH"
    assert len(d1["proposed_actions"]) >= 1
    first_action_id = d1["proposed_actions"][0]["action_id"]

    app_res = client.post(
        "/api/cases/CASE-001/actions/approve",
        json={"action_id": first_action_id, "decision": "approve", "analyst_note": "Mock test approval"},
    )
    assert app_res.status_code == 200, app_res.text
    app_data = app_res.json()
    assert app_data["action"]["status"] == "approved"
    assert "+05:30" in app_data["audit_entry"]["timestamp_ist"]

    t7 = client.post("/api/cases/CASE-007/triage")
    assert t7.status_code == 200, t7.text
    d7 = t7.json()
    assert d7["assessment"]["band"] == "LOW"
    assert d7["assessment"]["score"] <= 25
    assert any(a["tool_name"] == "auto_resolve" and a["status"] == "auto_executed" for a in d7["proposed_actions"])
    assert len(d7["audit_entries"]) == 1

    qa = client.post("/api/cases/CASE-001/qa", json={"question": "Compare ledger and claimed amount"})
    assert qa.status_code == 200, qa.text
    assert qa.json()["case_id"] == "CASE-001"
    print("  OK: Offline MOCK_MODE=1 workflow passed.")


def run_live_gemini_probes() -> None:
    """Verify real Gemini Interactions API structured JSON on gemini-helium + probe gemini-4-neon."""
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key:
        raise RuntimeError("GEMINI_API_KEY must be set in the environment for --live-gemini.")

    models = get_model_config()
    # Unified SDK only (google-genai >= 3.8.0); never use legacy google-generativeai.
    genai_client = genai.Client(api_key=api_key)

    print(f"[LIVE 1/2] Probing structured JSON on {models['primary']} (Interactions API v1) ...")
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
    findings = [(f["file"], f["status"], f.get("ledger_value"), f.get("evidence_value")) for f in assessment["evidence_findings"]]
    rules = [(s["rule_id"], s["score_impact"]) for s in assessment["signals"]]
    print(f"\n=== {label} ===")
    print(f"  Pre-triage: {pretriage['likely_fraud_pattern']} | priority={pretriage['priority']} | conf={pretriage['confidence']}")
    print(f"  Assessment: score={assessment['score']} | band={assessment['band']} | rec={assessment['recommended_action']}")
    print(f"  Signals:    {rules}")
    print(f"  Evidence:   {findings}")
    print(f"  Actions:    {actions}")
    print(f"  Models:     {json.dumps(payload['models_used'])}")
    print(f"  Latency ms: {json.dumps(payload['latency_ms'])}")


def run_live_hero_cases(client: TestClient) -> None:
    """Run live Phase 2 verification on CASE-001, CASE-007, CASE-009, Q&A, and HITL approval."""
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

    # Verify HITL approval on CASE-001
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
    assert "4,850" in ans or "4850" in ans, "Q&A answer missing ledger amount ₹4,850"
    assert "48,500" in ans or "48500" in ans, "Q&A answer missing claimed amount ₹48,500"
    assert "TXN-20001" in ans, "Q&A answer missing TXN-20001"


def main() -> int:
    parser = argparse.ArgumentParser(description="FinGuard AI Phase 2 smoke test suite")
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

    client = TestClient(app)
    run_core_endpoint_tests(client)

    if is_mock_mode() and not args.live_gemini and not args.hero_cases:
        run_mock_workflow_tests(client)

    if args.live_gemini:
        run_live_gemini_probes()

    if args.hero_cases:
        run_live_hero_cases(client)

    print("\nALL REQUESTED SMOKE TESTS PASSED.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
