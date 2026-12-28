"""Gemini 4 multi-model fraud-triage, HITL tool-calling, and grounded Q&A service.

Uses the unified ``google-genai`` SDK (>= 3.8.0) and the stable v1 Interactions API
(``client.interactions.create``). Legacy SDKs (``google-generativeai``,
``google-cloud-aiplatform``) and deprecated models (``gemini-2.5-*``, ``gemini-2.0-*``,
``gemini-1.5-*``, ``gemini-4-argon``, ``gemini-3-flash-preview``) are strictly unsupported.
"""

from __future__ import annotations

import base64
import json
import logging
import os
import time
import uuid
from pathlib import Path
from typing import Any, Optional

from google import genai

from .data_store import DataStore, now_ist_iso, store as default_store, strip_ground_truth
from .schemas import (
    AuditEntry,
    EvidenceFinding,
    FinGuardRiskAssessment,
    PreTriageResult,
    ProposedAction,
    QAResponse,
    RiskSignal,
    ToolName,
    TriageResponse,
)

logger = logging.getLogger("finguard.gemini_service")

DEFAULT_MODEL_FAST = "gemini-4-hydrogen"
DEFAULT_MODEL_PRIMARY = "gemini-helium"
DEFAULT_MODEL_ORCHESTRATOR = "gemini-4-neon"

MAX_OUTPUT_TOKENS = 32_768

VALID_TOOL_NAMES: frozenset[str] = frozenset(
    {
        "freeze_card",
        "initiate_chargeback",
        "auto_resolve",
        "escalate_to_analyst",
        "generate_case_brief",
    }
)

ESCALATION_EVIDENCE_STATUSES: frozenset[str] = frozenset(
    {"TAMPERED", "MISMATCH", "PHISHING_INDICATOR"}
)

IMAGE_MIME_TYPES: dict[str, str] = {
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
}


class GeminiServiceError(RuntimeError):
    """Raised when Gemini configuration or live API calls fail."""


def is_mock_mode() -> bool:
    """Return True only when MOCK_MODE is explicitly enabled in the environment."""
    return os.environ.get("MOCK_MODE", "0").strip().lower() in {"1", "true", "yes", "on"}


def get_model_config() -> dict[str, str]:
    """Return verified Gemini 4 model IDs from environment or exact defaults."""
    return {
        "fast": os.environ.get("GEMINI_MODEL_FAST", DEFAULT_MODEL_FAST).strip() or DEFAULT_MODEL_FAST,
        "primary": (
            os.environ.get("GEMINI_MODEL_PRIMARY", DEFAULT_MODEL_PRIMARY).strip() or DEFAULT_MODEL_PRIMARY
        ),
        "orchestrator": (
            os.environ.get("GEMINI_MODEL_ORCHESTRATOR", DEFAULT_MODEL_ORCHESTRATOR).strip()
            or DEFAULT_MODEL_ORCHESTRATOR
        ),
    }


def _create_genai_client() -> genai.Client:
    """Initialize the unified google-genai Client using GEMINI_API_KEY from the environment only."""
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key:
        raise GeminiServiceError(
            "GEMINI_API_KEY is not set in the environment. Configure GEMINI_API_KEY for live Gemini calls "
            "or set MOCK_MODE=1 for offline UI development."
        )
    # Unified SDK only (google-genai >= 3.8.0); defaults to stable v1 Interactions API.
    # Never use legacy google-generativeai or google-cloud-aiplatform.
    return genai.Client(api_key=api_key)


def _elapsed_ms(start_perf: float) -> int:
    return max(1, int(round((time.perf_counter() - start_perf) * 1000)))


def _strip_json_fences(raw: str) -> str:
    """Remove accidental markdown code fences if present around JSON text."""
    text = (raw or "").strip()
    if text.startswith("```"):
        lines = text.splitlines()
        if lines and lines[0].startswith("```"):
            lines = lines[1:]
        if lines and lines[-1].strip() == "```":
            lines = lines[:-1]
        text = "\n".join(lines).strip()
    return text


def _build_case_context_payload(
    case: dict[str, Any],
    recent_txns: list[dict[str, Any]],
    primary_txn: Optional[dict[str, Any]] = None,
    related_txns: Optional[list[dict[str, Any]]] = None,
) -> dict[str, Any]:
    """Assemble an anti-leakage JSON payload of the case and ledger context for prompts."""
    safe_case = strip_ground_truth(case)
    payload: dict[str, Any] = {
        "dispute_case": safe_case,
        "primary_transaction": primary_txn,
        "related_transactions": related_txns or [],
        "recent_10_account_transactions": recent_txns,
    }
    return payload


def _build_multimodal_evidence_blocks(
    evidence_files: list[str],
    data_store: Any,
) -> list[dict[str, Any]]:
    """Build Interactions API multimodal content blocks for attached PNG/JPG/PDF evidence."""
    blocks: list[dict[str, Any]] = []
    for filename in evidence_files:
        raw_bytes: Optional[bytes] = None
        mime_type: Optional[str] = None

        if hasattr(data_store, "read_evidence_bytes"):
            byte_pair = data_store.read_evidence_bytes(filename)
            if byte_pair is not None:
                raw_bytes, mime_type = byte_pair

        if raw_bytes is None and hasattr(data_store, "resolve_evidence_path"):
            resolved = data_store.resolve_evidence_path(filename)
            if resolved is not None and resolved.is_file():
                raw_bytes = resolved.read_bytes()
                ext_local = resolved.suffix.lower()
                mime_type = IMAGE_MIME_TYPES.get(ext_local) or (
                    "application/pdf" if ext_local == ".pdf" else None
                )

        if raw_bytes is None:
            logger.warning("Evidence file '%s' could not be resolved; skipping.", filename)
            continue

        b64_data = base64.b64encode(raw_bytes).decode("ascii")
        ext = Path(filename).suffix.lower()
        effective_mime = (mime_type or "").lower()

        blocks.append(
            {
                "type": "text",
                "text": (
                    f"Attached evidence file (exact filename to cite in evidence_findings): {filename}"
                ),
            }
        )
        if effective_mime in {"image/png", "image/jpeg"} or ext in IMAGE_MIME_TYPES:
            img_mime = (
                effective_mime
                if effective_mime in {"image/png", "image/jpeg"}
                else IMAGE_MIME_TYPES[ext]
            )
            blocks.append(
                {
                    "type": "image",
                    "data": b64_data,
                    "mime_type": img_mime,
                }
            )
        elif effective_mime == "application/pdf" or ext == ".pdf":
            # gemini-helium renders 288 DPI page_image by default for PDF documents.
            blocks.append(
                {
                    "type": "document",
                    "data": b64_data,
                    "mime_type": "application/pdf",
                }
            )
        else:
            logger.warning("Unsupported evidence extension '%s' for file '%s'.", ext, filename)
    return blocks


def _should_escalate_to_orchestrator(
    case: dict[str, Any],
    assessment: FinGuardRiskAssessment,
    evidence_findings: list[EvidenceFinding],
    pretriage: PreTriageResult,
) -> tuple[bool, list[str]]:
    """Evaluate research.md §3 escalation gates for routing Stage 3 to gemini-4-neon."""
    reasons: list[str] = []
    if assessment.band == "HIGH":
        reasons.append("assessment_band_HIGH")
    if any(f.status in ESCALATION_EVIDENCE_STATUSES for f in evidence_findings):
        reasons.append("adverse_evidence_finding")
    if str(case.get("segment", "")).strip().upper() == "SME":
        reasons.append("segment_SME")
    if pretriage.confidence < 0.7:
        reasons.append(f"low_pretriage_confidence({pretriage.confidence:.2f})")
    return (bool(reasons), reasons)


def _extract_action_rationale(tool_name: str, arguments: dict[str, Any], fallback_summary: str) -> str:
    """Extract a concise human-readable rationale from tool arguments."""
    for key in (
        "rationale",
        "reason",
        "escalation_notes",
        "executive_brief",
        "customer_notification_summary",
    ):
        val = arguments.get(key)
        if isinstance(val, str) and val.strip():
            return val.strip()
    return fallback_summary


def _enforce_hitl_policy(
    tool_name: ToolName,
    arguments: dict[str, Any],
    assessment: FinGuardRiskAssessment,
) -> tuple[bool, str]:
    """Enforce FinGuard policy_rules.md HITL approval requirements for a proposed tool call.

    Returns ``(requires_approval, initial_status)``.
    """
    if tool_name in {"freeze_card", "initiate_chargeback", "escalate_to_analyst", "generate_case_brief"}:
        return (True, "pending_approval")
    if tool_name == "auto_resolve":
        if assessment.band == "LOW" and assessment.score <= 25:
            return (False, "auto_executed")
        return (True, "pending_approval")
    return (True, "pending_approval")


def format_case_brief_text(arguments: dict[str, Any], case_id: str) -> str:
    """Format an auditor-ready case brief string from generate_case_brief tool arguments."""
    lines: list[str] = []
    cid = str(arguments.get("case_id") or case_id)
    band = arguments.get("risk_band", "UNKNOWN")
    score = arguments.get("risk_score", "N/A")
    lines.append(f"AUDITOR CASE BRIEF — {cid} (Risk: {band} / {score}/100)")

    txn_ids = arguments.get("txn_ids")
    if isinstance(txn_ids, list) and txn_ids:
        lines.append(f"Transactions: {', '.join(str(t) for t in txn_ids)}")

    timestamps = arguments.get("timestamps_ist")
    if isinstance(timestamps, list) and timestamps:
        lines.append(f"Timestamps (IST): {', '.join(str(ts) for ts in timestamps)}")

    rules = arguments.get("cited_rules")
    if isinstance(rules, list) and rules:
        lines.append(f"Policy Rules Cited: {', '.join(str(r) for r in rules)}")

    evidence_summary = arguments.get("evidence_summary")
    if isinstance(evidence_summary, str) and evidence_summary.strip():
        lines.append(f"\nEvidence Summary:\n{evidence_summary.strip()}")

    exec_brief = arguments.get("executive_brief")
    if isinstance(exec_brief, str) and exec_brief.strip():
        lines.append(f"\nExecutive Investigation Narrative:\n{exec_brief.strip()}")

    next_steps = arguments.get("recommended_next_steps")
    if isinstance(next_steps, list) and next_steps:
        lines.append("\nRecommended Next Steps:")
        for idx, step in enumerate(next_steps, start=1):
            lines.append(f"{idx}. {step}")

    return "\n".join(lines)


def build_simulated_execution_details(
    action: ProposedAction,
    decision: str,
    analyst_note: Optional[str] = None,
) -> tuple[dict[str, Any], Optional[str]]:
    """Simulate execution of an approved or rejected HITL banking tool and return (details, case_brief)."""
    ref_token = uuid.uuid4().hex[:8].upper()
    prefix_map = {
        "freeze_card": "SIM-FRZ",
        "initiate_chargeback": "SIM-DSP",
        "auto_resolve": "SIM-CLR",
        "escalate_to_analyst": "SIM-ESC",
        "generate_case_brief": "SIM-BRF",
    }
    sim_ref = f"{prefix_map.get(action.tool_name, 'SIM-ACT')}-{ref_token}"

    details: dict[str, Any] = {
        "action_id": action.action_id,
        "tool_name": action.tool_name,
        "arguments": action.arguments,
        "simulated_reference_id": sim_ref if decision == "approve" else None,
        "synthetic_execution": True,
    }
    if analyst_note:
        details["analyst_note"] = analyst_note

    case_brief: Optional[str] = None
    if decision == "approve":
        if action.tool_name == "freeze_card":
            scope = action.arguments.get("scope", "temporary_card_freeze")
            account_id = action.arguments.get("account_id", "unknown")
            details["execution_summary"] = (
                f"Simulated containment executed ({sim_ref}): applied '{scope}' on account {account_id}."
            )
        elif action.tool_name == "initiate_chargeback":
            rail = action.arguments.get("dispute_rail", "CARD_CHARGEBACK")
            txn_id = action.arguments.get("txn_id", "unknown")
            amt = action.arguments.get("amount_inr", "unknown")
            details["execution_summary"] = (
                f"Simulated dispute submitted ({sim_ref}) via {rail} for {txn_id} (INR {amt})."
            )
        elif action.tool_name == "auto_resolve":
            txn_id = action.arguments.get("txn_id", "unknown")
            code = action.arguments.get("resolution_code", "TRUSTED_LEGITIMATE_SPEND")
            details["execution_summary"] = (
                f"Simulated false-positive clearance ({sim_ref}): {txn_id} resolved under {code}."
            )
        elif action.tool_name == "escalate_to_analyst":
            queue = action.arguments.get("queue", "SENIOR_FRAUD_DESK")
            credit = action.arguments.get("provisional_credit_decision", "HOLD")
            details["execution_summary"] = (
                f"Simulated escalation queued ({sim_ref}) to {queue}; provisional credit stance: {credit}."
            )
        elif action.tool_name == "generate_case_brief":
            cid = str(action.arguments.get("case_id") or "")
            case_brief = format_case_brief_text(action.arguments, cid)
            details["execution_summary"] = f"Auditor-ready case brief compiled and archived ({sim_ref})."
    else:
        details["execution_summary"] = (
            f"Analyst rejected proposed action '{action.tool_name}'; no simulated banking action executed."
        )

    return details, case_brief


# ---------------------------------------------------------------------------
# Stage 1: Fast Pre-Triage (gemini-4-hydrogen)
# ---------------------------------------------------------------------------


def pretriage_case(
    case: dict[str, Any],
    recent_txns: list[dict[str, Any]],
    *,
    primary_txn: Optional[dict[str, Any]] = None,
    related_txns: Optional[list[dict[str, Any]]] = None,
    client: Optional[genai.Client] = None,
    data_store: DataStore = default_store,
) -> tuple[PreTriageResult, str, int]:
    """Run Stage 1 fast pre-triage using gemini-4-hydrogen with structured JSON output."""
    t0 = time.perf_counter()
    models = get_model_config()
    model_id = models["fast"]

    genai_client = client or _create_genai_client()
    sys_prompt = (
        data_store.load_prompt("system_triage_agent.md").strip()
        + "\n\n---\n\n"
        + data_store.load_prompt("pretriage_prompt.md").strip()
    )
    context_payload = _build_case_context_payload(
        case=case,
        recent_txns=recent_txns,
        primary_txn=primary_txn,
        related_txns=related_txns,
    )
    user_prompt = (
        "Perform Stage 1 Fast Pre-Triage on the following synthetic dispute case and recent account "
        "transaction history. Return valid JSON matching PreTriageResult.\n\n"
        f"{json.dumps(context_payload, indent=2, ensure_ascii=False)}"
    )

    interaction = genai_client.interactions.create(
        model=model_id,
        system_instruction=sys_prompt,
        input=user_prompt,
        response_format={
            "type": "text",
            "mime_type": "application/json",
            "schema": PreTriageResult.model_json_schema(),
        },
        generation_config={
            "thinking_level": "low",
            "max_output_tokens": MAX_OUTPUT_TOKENS,
        },
    )

    raw_json = _strip_json_fences(interaction.output_text or "")
    if not raw_json:
        raise GeminiServiceError(f"Empty response from {model_id} during pre-triage.")

    result = PreTriageResult.model_validate_json(raw_json)
    return result, model_id, _elapsed_ms(t0)


# ---------------------------------------------------------------------------
# Stage 2: Multimodal Verification & Structured 0-100 Scoring (gemini-helium)
# ---------------------------------------------------------------------------


def assess_case(
    case: dict[str, Any],
    recent_txns: list[dict[str, Any]],
    evidence_files: list[str],
    pretriage: PreTriageResult,
    *,
    primary_txn: Optional[dict[str, Any]] = None,
    related_txns: Optional[list[dict[str, Any]]] = None,
    client: Optional[genai.Client] = None,
    data_store: DataStore = default_store,
) -> tuple[FinGuardRiskAssessment, str, int]:
    """Run Stage 2 multimodal evidence cross-verification and 0-100 risk scoring on gemini-helium."""
    t0 = time.perf_counter()
    models = get_model_config()
    model_id = models["primary"]

    genai_client = client or _create_genai_client()
    sys_prompt = (
        data_store.load_prompt("system_triage_agent.md").strip()
        + "\n\n---\n\n"
        + data_store.load_prompt("multimodal_verification.md").strip()
        + "\n\n---\n\n"
        + "## Authoritative Policy Rulebook (data/policy_rules.md)\n\n"
        + data_store.get_policy_rules().strip()
    )

    context_payload = _build_case_context_payload(
        case=case,
        recent_txns=recent_txns,
        primary_txn=primary_txn,
        related_txns=related_txns,
    )
    context_payload["stage_1_pretriage_summary"] = pretriage.model_dump()
    context_payload["attached_evidence_filenames"] = list(evidence_files)

    text_block = {
        "type": "text",
        "text": (
            "Perform Stage 2 Multimodal Evidence Verification and Explainable 0-100 Risk Scoring. "
            "Cross-verify every attached file (if any) against the core ledger, related transactions, "
            "and recent 10 account transactions. Cite exact RULE-* IDs, TXN-* IDs, INR amounts, and "
            "IST timestamps. Return valid JSON matching FinGuardRiskAssessment.\n\n"
            f"{json.dumps(context_payload, indent=2, ensure_ascii=False)}"
        ),
    }

    input_blocks: list[dict[str, Any]] = [text_block]
    input_blocks.extend(_build_multimodal_evidence_blocks(evidence_files, data_store))

    interaction = genai_client.interactions.create(
        model=model_id,
        system_instruction=sys_prompt,
        input=input_blocks,
        response_format={
            "type": "text",
            "mime_type": "application/json",
            "schema": FinGuardRiskAssessment.model_json_schema(),
        },
        generation_config={
            "thinking_level": "medium",
            "max_output_tokens": MAX_OUTPUT_TOKENS,
        },
    )

    raw_json = _strip_json_fences(interaction.output_text or "")
    if not raw_json:
        raise GeminiServiceError(f"Empty response from {model_id} during multimodal risk assessment.")

    assessment = FinGuardRiskAssessment.model_validate_json(raw_json)
    return assessment, model_id, _elapsed_ms(t0)


# ---------------------------------------------------------------------------
# Stage 3: Orchestration & HITL Tool Calling (gemini-4-neon -> gemini-helium fallback)
# ---------------------------------------------------------------------------


def _run_tool_calling_turns(
    genai_client: genai.Client,
    *,
    model_id: str,
    thinking_level: str,
    sys_prompt: str,
    investigation_prompt: str,
    tools: list[dict[str, Any]],
    assessment: FinGuardRiskAssessment,
) -> list[ProposedAction]:
    """Execute flat function-calling turn(s) on the Interactions API with turn-scoped config."""
    gen_cfg = {
        "thinking_level": thinking_level,
        "max_output_tokens": MAX_OUTPUT_TOKENS,
    }

    turn1 = genai_client.interactions.create(
        model=model_id,
        system_instruction=sys_prompt,
        input=investigation_prompt,
        tools=tools,
        generation_config=gen_cfg,
    )

    collected_actions: list[ProposedAction] = []
    seen_tools: set[str] = set()

    def _collect_from_steps(steps: Any) -> list[dict[str, Any]]:
        results_payload: list[dict[str, Any]] = []
        for step in steps or []:
            if getattr(step, "type", None) != "function_call":
                continue
            tool_name = str(getattr(step, "name", "") or "")
            if tool_name not in VALID_TOOL_NAMES:
                logger.warning("Ignoring unknown tool call '%s' from %s.", tool_name, model_id)
                continue
            raw_args = getattr(step, "arguments", None)
            args_dict: dict[str, Any] = dict(raw_args) if isinstance(raw_args, dict) else {}
            call_id = str(getattr(step, "id", "") or f"call-{uuid.uuid4().hex[:8]}")

            requires_approval, initial_status = _enforce_hitl_policy(
                tool_name,  # type: ignore[arg-type]
                args_dict,
                assessment,
            )
            action_id = f"ACT-{uuid.uuid4().hex[:8].upper()}"

            # Deduplicate identical repeated tool calls in a single triage run
            if tool_name not in seen_tools:
                seen_tools.add(tool_name)
                rationale = _extract_action_rationale(tool_name, args_dict, assessment.summary)
                collected_actions.append(
                    ProposedAction(
                        action_id=action_id,
                        tool_name=tool_name,  # type: ignore[arg-type]
                        arguments=args_dict,
                        rationale=rationale,
                        requires_approval=requires_approval,
                        status=initial_status,  # type: ignore[arg-type]
                    )
                )

            results_payload.append(
                {
                    "type": "function_result",
                    "name": tool_name,
                    "call_id": call_id,
                    "result": {
                        "action_id": action_id,
                        "status": (
                            "auto_executed"
                            if not requires_approval
                            else "proposed_pending_human_approval"
                        ),
                        "requires_approval": requires_approval,
                    },
                }
            )
        return results_payload

    turn1_results = _collect_from_steps(turn1.steps)

    # If the model responded with prose instead of calling a tool on turn 1, prompt once on the chain.
    if not turn1_results:
        retry_turn = genai_client.interactions.create(
            model=model_id,
            system_instruction=sys_prompt,  # turn-scoped: byte-identical
            input=(
                "You must invoke the appropriate FinGuard function-calling tool(s) now "
                "(e.g., freeze_card, initiate_chargeback, auto_resolve, escalate_to_analyst, "
                "and generate_case_brief for MEDIUM/HIGH cases). Do not reply with plain text only."
            ),
            tools=tools,  # turn-scoped: byte-identical
            previous_interaction_id=turn1.id,
            generation_config=gen_cfg,  # turn-scoped: byte-identical
        )
        turn1 = retry_turn
        turn1_results = _collect_from_steps(retry_turn.steps)

    # Close the function-calling loop with function_result steps (also captures any companion
    # generate_case_brief call the orchestrator decides to emit on turn 2).
    if turn1_results:
        turn2 = genai_client.interactions.create(
            model=model_id,
            system_instruction=sys_prompt,  # turn-scoped: byte-identical
            input=turn1_results,
            tools=tools,  # turn-scoped: byte-identical
            previous_interaction_id=turn1.id,
            generation_config=gen_cfg,  # turn-scoped: byte-identical
        )
        turn2_results = _collect_from_steps(turn2.steps)
        if turn2_results:
            # Close turn2 tool calls cleanly so the server-side interaction completes.
            genai_client.interactions.create(
                model=model_id,
                system_instruction=sys_prompt,
                input=turn2_results,
                tools=tools,
                previous_interaction_id=turn2.id,
                generation_config=gen_cfg,
            )

    return collected_actions


def propose_actions(
    case: dict[str, Any],
    assessment: FinGuardRiskAssessment,
    evidence_findings: list[EvidenceFinding],
    pretriage: PreTriageResult,
    *,
    recent_txns: Optional[list[dict[str, Any]]] = None,
    primary_txn: Optional[dict[str, Any]] = None,
    related_txns: Optional[list[dict[str, Any]]] = None,
    client: Optional[genai.Client] = None,
    data_store: DataStore = default_store,
) -> tuple[list[ProposedAction], dict[str, Any], int]:
    """Run Stage 3 action orchestration via function calling with Neon -> Helium fallback."""
    t0 = time.perf_counter()
    models = get_model_config()
    primary_model = models["primary"]
    orchestrator_model = models["orchestrator"]

    escalate, escalation_reasons = _should_escalate_to_orchestrator(
        case=case,
        assessment=assessment,
        evidence_findings=evidence_findings,
        pretriage=pretriage,
    )
    target_model = orchestrator_model if escalate else primary_model
    target_thinking = "high" if target_model == orchestrator_model else "medium"

    genai_client = client or _create_genai_client()
    sys_prompt = (
        data_store.load_prompt("system_triage_agent.md").strip()
        + "\n\n---\n\n"
        + data_store.load_prompt("orchestrator_prompt.md").strip()
        + "\n\n---\n\n"
        + "## Authoritative Policy Rulebook (data/policy_rules.md)\n\n"
        + data_store.get_policy_rules().strip()
    )
    tools: list[dict[str, Any]] = data_store.load_prompt_json("function_declarations.json")

    context_payload = _build_case_context_payload(
        case=case,
        recent_txns=recent_txns or [],
        primary_txn=primary_txn,
        related_txns=related_txns,
    )
    context_payload["stage_1_pretriage"] = pretriage.model_dump()
    context_payload["stage_2_risk_assessment"] = assessment.model_dump()
    context_payload["escalation_reasons"] = escalation_reasons

    investigation_prompt = (
        "Review the Stage 1 pre-triage, Stage 2 multimodal FinGuardRiskAssessment, core ledger "
        "records, and recent account transactions below. Invoke the policy-required FinGuard "
        "function-calling tool(s) now with exact grounded parameters.\n"
        "- For HIGH or MEDIUM cases, invoke the primary action tool (freeze_card, "
        "initiate_chargeback, or escalate_to_analyst) AND generate_case_brief.\n"
        "- For clear LOW cases (score <= 25), invoke auto_resolve cleanly.\n\n"
        f"{json.dumps(context_payload, indent=2, ensure_ascii=False)}"
    )

    fallback_triggered = False
    fallback_reason: Optional[str] = None
    actual_model = target_model

    try:
        proposed = _run_tool_calling_turns(
            genai_client,
            model_id=target_model,
            thinking_level=target_thinking,
            sys_prompt=sys_prompt,
            investigation_prompt=investigation_prompt,
            tools=tools,
            assessment=assessment,
        )
    except Exception as exc:
        if target_model != primary_model:
            fallback_triggered = True
            fallback_reason = f"{type(exc).__name__}: {str(exc)[:240]}"
            actual_model = f"{primary_model} (fallback from {target_model})"
            logger.warning(
                "Orchestrator model '%s' failed (%s); falling back to '%s'.",
                target_model,
                fallback_reason,
                primary_model,
            )
            proposed = _run_tool_calling_turns(
                genai_client,
                model_id=primary_model,
                thinking_level="medium",
                sys_prompt=sys_prompt,
                investigation_prompt=investigation_prompt,
                tools=tools,
                assessment=assessment,
            )
        else:
            raise

    routing_meta: dict[str, Any] = {
        "model_used": actual_model,
        "escalated_to_orchestrator": escalate,
        "escalation_reasons": escalation_reasons,
        "fallback_triggered": fallback_triggered,
        "fallback_reason": fallback_reason,
    }
    return proposed, routing_meta, _elapsed_ms(t0)


# ---------------------------------------------------------------------------
# Full 3-Stage Triage Pipeline
# ---------------------------------------------------------------------------


def _run_mock_triage(
    case: dict[str, Any],
    recent_txns: list[dict[str, Any]],
) -> TriageResponse:
    """Offline MOCK_MODE=1 triage generator strictly for UI development without Gemini calls."""
    safe_case = strip_ground_truth(case)
    case_id = str(safe_case["case_id"])
    txn_id = str(safe_case.get("primary_txn_id") or "TXN-UNKNOWN")
    amount = float(safe_case.get("amount_inr") or 0.0)
    claimed = float(safe_case.get("claimed_amount_inr") or amount)
    channel = str(safe_case.get("channel") or "CARD_POS")
    evidence_files = list(safe_case.get("evidence_files") or [])

    discrepancy = abs(amount - claimed) > 0.01
    is_low_demo = (not discrepancy) and ("legitimate" in str(safe_case.get("title", "")).lower())

    if is_low_demo:
        score = 14
        band = "LOW"
        rec_action: ToolName = "auto_resolve"
        signals = [
            RiskSignal(
                rule_id="RULE-FP-01",
                title="[MOCK] Corroborated Legitimate Activity",
                detail=f"[MOCK_MODE=1] Simulated low-risk clearance for {txn_id} (INR {amount:,.0f}).",
                score_impact=-35,
            )
        ]
        ev_findings = [
            EvidenceFinding(
                file=fname,
                status="MATCH",
                detail=f"[MOCK_MODE=1] Offline simulated verification match for {fname}.",
                ledger_value=f"₹{amount:,.0f}",
                evidence_value=f"₹{claimed:,.0f}",
            )
            for fname in evidence_files
        ]
        action_id = f"ACT-MOCK-{uuid.uuid4().hex[:6].upper()}"
        proposed = [
            ProposedAction(
                action_id=action_id,
                tool_name="auto_resolve",
                arguments={
                    "case_id": case_id,
                    "txn_id": txn_id,
                    "resolution_code": "CORROBORATED_TRAVEL",
                    "cited_rules": ["RULE-FP-01"],
                    "customer_notification_summary": "[MOCK] Transaction verified and cleared.",
                    "rationale": f"[MOCK_MODE=1] Simulated auto-clear for {txn_id}.",
                },
                rationale=f"[MOCK_MODE=1] Simulated auto-clear for {txn_id}.",
                requires_approval=False,
                status="auto_executed",
            )
        ]
        audit_entries = [
            AuditEntry(
                entry_id=f"AUD-MOCK-{uuid.uuid4().hex[:6].upper()}",
                case_id=case_id,
                timestamp_ist=now_ist_iso(),
                actor="finguard-auto",
                action="auto_resolve",
                decision="auto_executed",
                details={
                    "action_id": action_id,
                    "mock_mode": True,
                    "execution_summary": f"[MOCK_MODE=1] Auto-resolved {case_id} (score {score} <= 25).",
                },
            )
        ]
    else:
        score = 88 if discrepancy else 76
        band = "HIGH"
        rec_action = "escalate_to_analyst"
        rule_id = "RULE-EVID-01" if discrepancy else "RULE-DEV-01"
        signals = [
            RiskSignal(
                rule_id=rule_id,
                title="[MOCK] Simulated High-Risk Signal",
                detail=(
                    f"[MOCK_MODE=1] Offline simulated finding on {txn_id}: "
                    f"ledger ₹{amount:,.0f} vs claimed ₹{claimed:,.0f}."
                ),
                score_impact=50 if discrepancy else 40,
            )
        ]
        ev_findings = [
            EvidenceFinding(
                file=fname,
                status=(
                    "TAMPERED"
                    if discrepancy and fname.lower().endswith((".png", ".jpg", ".jpeg"))
                    else "MATCH"
                ),
                detail=f"[MOCK_MODE=1] Offline simulated check of {fname}.",
                ledger_value=f"₹{amount:,.0f}",
                evidence_value=f"₹{claimed:,.0f}",
            )
            for fname in evidence_files
        ]
        proposed = [
            ProposedAction(
                action_id=f"ACT-MOCK-{uuid.uuid4().hex[:6].upper()}",
                tool_name="escalate_to_analyst",
                arguments={
                    "case_id": case_id,
                    "priority": "HIGH",
                    "queue": "DOCUMENT_FORENSICS" if discrepancy else "SENIOR_FRAUD_DESK",
                    "provisional_credit_decision": "DENY" if discrepancy else "HOLD",
                    "txn_ids": [txn_id],
                    "cited_rules": [rule_id],
                    "escalation_notes": f"[MOCK_MODE=1] Simulated escalation for {case_id}.",
                },
                rationale=f"[MOCK_MODE=1] Simulated escalation for {case_id}.",
                requires_approval=True,
                status="pending_approval",
            ),
            ProposedAction(
                action_id=f"ACT-MOCK-{uuid.uuid4().hex[:6].upper()}",
                tool_name="generate_case_brief",
                arguments={
                    "case_id": case_id,
                    "risk_band": band,
                    "risk_score": score,
                    "txn_ids": [txn_id],
                    "timestamps_ist": [str(safe_case.get("timestamp_ist") or now_ist_iso())],
                    "cited_rules": [rule_id],
                    "evidence_summary": f"[MOCK_MODE=1] {len(evidence_files)} evidence file(s) attached.",
                    "executive_brief": (
                        f"[MOCK_MODE=1] Offline simulated auditor brief for {case_id} ({txn_id})."
                    ),
                    "recommended_next_steps": [
                        "[MOCK_MODE=1] Switch to MOCK_MODE=0 for live Gemini 4 verification."
                    ],
                },
                rationale=f"[MOCK_MODE=1] Offline simulated case brief for {case_id}.",
                requires_approval=True,
                status="pending_approval",
            ),
        ]
        audit_entries = []

    pretriage = PreTriageResult(
        channel=channel,
        likely_fraud_pattern="mock_false_positive" if is_low_demo else "mock_high_risk",
        priority="LOW" if is_low_demo else "HIGH",
        needs_deep_evidence=bool(evidence_files),
        confidence=0.85,
        one_line_summary=f"[MOCK_MODE=1] Simulated pre-triage for {case_id} ({txn_id}, ₹{amount:,.0f}).",
    )
    assessment = FinGuardRiskAssessment(
        case_id=case_id,
        score=score,
        band=band,  # type: ignore[arg-type]
        confidence=0.85,
        summary=f"[MOCK_MODE=1] Offline simulated {band} assessment ({score}/100) for {case_id} ({txn_id}).",
        signals=signals,
        evidence_findings=ev_findings,
        reasoning_trace=[
            f"1. [MOCK_MODE=1] Loaded {case_id} with {len(recent_txns)} recent account transactions.",
            f"2. [MOCK_MODE=1] Offline UI development mode active — no live Gemini call executed.",
        ],
        recommended_action=rec_action,
    )

    return TriageResponse(
        case_id=case_id,
        mock_mode=True,
        pretriage=pretriage,
        assessment=assessment,
        proposed_actions=proposed,
        audit_entries=audit_entries,
        models_used={
            "pretriage": "mock-offline (MOCK_MODE=1)",
            "assessment": "mock-offline (MOCK_MODE=1)",
            "actions": "mock-offline (MOCK_MODE=1)",
            "fallback_triggered": False,
            "fallback_reason": None,
        },
        latency_ms={"pretriage": 5, "assessment": 10, "actions": 5, "total": 20},
    )


def run_full_triage(
    case_id: str,
    *,
    data_store: DataStore = default_store,
) -> TriageResponse:
    """Execute the full 3-stage FinGuard AI triage pipeline for a dispute case."""
    safe_case = data_store.get_prompt_safe_case(case_id)
    if safe_case is None:
        raise KeyError(f"Case '{case_id}' not found.")

    account_id = str(safe_case.get("account_id") or "")
    primary_txn_id = safe_case.get("primary_txn_id")
    related_txn_ids = list(safe_case.get("related_txn_ids") or [])
    evidence_files = list(safe_case.get("evidence_files") or [])

    primary_txn = data_store.get_transaction(primary_txn_id) if primary_txn_id else None
    related_txns = data_store.get_transactions_by_ids(related_txn_ids)
    recent_txns = data_store.get_recent_account_transactions(account_id, limit=10) if account_id else []

    if is_mock_mode():
        mock_response = _run_mock_triage(safe_case, recent_txns)
        for entry in mock_response.audit_entries:
            data_store.append_audit_entry(case_id, entry)
        data_store.save_triage_result(case_id, mock_response)
        return mock_response

    total_start = time.perf_counter()
    genai_client = _create_genai_client()

    # Stage 1: gemini-4-hydrogen pre-triage
    pretriage, pretriage_model, pretriage_ms = pretriage_case(
        safe_case,
        recent_txns,
        primary_txn=primary_txn,
        related_txns=related_txns,
        client=genai_client,
        data_store=data_store,
    )

    # Stage 2: gemini-helium multimodal verification + structured 0-100 risk JSON
    assessment, assessment_model, assessment_ms = assess_case(
        safe_case,
        recent_txns,
        evidence_files,
        pretriage,
        primary_txn=primary_txn,
        related_txns=related_txns,
        client=genai_client,
        data_store=data_store,
    )

    # Stage 3: gemini-4-neon (escalated) or gemini-helium (default / fallback) function calling
    proposed_actions, routing_meta, actions_ms = propose_actions(
        safe_case,
        assessment,
        assessment.evidence_findings,
        pretriage,
        recent_txns=recent_txns,
        primary_txn=primary_txn,
        related_txns=related_txns,
        client=genai_client,
        data_store=data_store,
    )

    # Auto-execute auto_resolve ONLY when policy allows (band == LOW and score <= 25)
    new_audit_entries: list[AuditEntry] = []
    for action in proposed_actions:
        if action.status == "auto_executed" and not action.requires_approval:
            exec_details, brief = build_simulated_execution_details(action, decision="approve")
            exec_details["policy_rule"] = "LOW risk score <= 25 auto-execution permitted"
            entry = AuditEntry(
                entry_id=f"AUD-{uuid.uuid4().hex[:8].upper()}",
                case_id=case_id,
                timestamp_ist=now_ist_iso(),
                actor="finguard-auto",
                action=action.tool_name,
                decision="auto_executed",
                details=exec_details,
                case_brief=brief,
            )
            data_store.append_audit_entry(case_id, entry)
            new_audit_entries.append(entry)

    total_ms = _elapsed_ms(total_start)

    response = TriageResponse(
        case_id=case_id,
        mock_mode=False,
        pretriage=pretriage,
        assessment=assessment,
        proposed_actions=proposed_actions,
        audit_entries=new_audit_entries,
        models_used={
            "pretriage": pretriage_model,
            "assessment": assessment_model,
            "actions": routing_meta["model_used"],
            "escalated_to_orchestrator": routing_meta["escalated_to_orchestrator"],
            "escalation_reasons": routing_meta["escalation_reasons"],
            "fallback_triggered": routing_meta["fallback_triggered"],
            "fallback_reason": routing_meta["fallback_reason"],
        },
        latency_ms={
            "pretriage": pretriage_ms,
            "assessment": assessment_ms,
            "actions": actions_ms,
            "total": total_ms,
        },
    )

    data_store.save_triage_result(case_id, response)
    return response


# ---------------------------------------------------------------------------
# Grounded Analyst Q&A Copilot (gemini-helium)
# ---------------------------------------------------------------------------


def answer_qa(
    case: dict[str, Any],
    assessment: Optional[FinGuardRiskAssessment],
    question: str,
    recent_txns: list[dict[str, Any]],
    *,
    primary_txn: Optional[dict[str, Any]] = None,
    related_txns: Optional[list[dict[str, Any]]] = None,
    proposed_actions: Optional[list[ProposedAction]] = None,
    audit_log: Optional[list[AuditEntry]] = None,
    client: Optional[genai.Client] = None,
    data_store: DataStore = default_store,
) -> QAResponse:
    """Answer an analyst follow-up question strictly grounded in case, evidence, and policy."""
    t0 = time.perf_counter()
    safe_case = strip_ground_truth(case)
    case_id = str(safe_case["case_id"])

    if is_mock_mode():
        txn_id = safe_case.get("primary_txn_id") or "N/A"
        amt = safe_case.get("amount_inr")
        claimed = safe_case.get("claimed_amount_inr")
        answer_text = (
            f"[MOCK_MODE=1] Offline simulated Q&A answer for {case_id} ({txn_id}): "
            f"Ledger amount is ₹{amt} vs claimed ₹{claimed}. Switch to MOCK_MODE=0 for live "
            "Gemini Helium grounded answers."
        )
        return QAResponse(
            case_id=case_id,
            question=question,
            answer=answer_text,
            model_used="mock-offline (MOCK_MODE=1)",
            latency_ms=_elapsed_ms(t0),
        )

    models = get_model_config()
    model_id = models["primary"]
    genai_client = client or _create_genai_client()

    sys_prompt = (
        data_store.load_prompt("system_triage_agent.md").strip()
        + "\n\n---\n\n"
        + data_store.load_prompt("case_qa_prompt.md").strip()
        + "\n\n---\n\n"
        + "## Authoritative Policy Rulebook (data/policy_rules.md)\n\n"
        + data_store.get_policy_rules().strip()
    )

    context_payload = _build_case_context_payload(
        case=safe_case,
        recent_txns=recent_txns,
        primary_txn=primary_txn,
        related_txns=related_txns,
    )
    context_payload["latest_risk_assessment"] = assessment.model_dump() if assessment else None
    context_payload["proposed_actions"] = (
        [a.model_dump() for a in proposed_actions] if proposed_actions else []
    )
    context_payload["audit_log"] = [e.model_dump() for e in audit_log] if audit_log else []

    text_block = {
        "type": "text",
        "text": (
            f"Analyst Question: {question.strip()}\n\n"
            "Answer strictly from the grounded case context, attached evidence files (if any), "
            "risk assessment, and policy rulebook below. Cite exact INR amounts, TXN-* IDs, "
            "IST timestamps, evidence filenames, and RULE-* IDs.\n\n"
            f"{json.dumps(context_payload, indent=2, ensure_ascii=False)}"
        ),
    }

    input_blocks: list[dict[str, Any]] = [text_block]
    evidence_files = list(safe_case.get("evidence_files") or [])
    if evidence_files:
        input_blocks.extend(_build_multimodal_evidence_blocks(evidence_files, data_store))

    interaction = genai_client.interactions.create(
        model=model_id,
        system_instruction=sys_prompt,
        input=input_blocks,
        generation_config={
            "thinking_level": "medium",
            "max_output_tokens": MAX_OUTPUT_TOKENS,
        },
    )

    answer_text = (interaction.output_text or "").strip()
    if not answer_text:
        raise GeminiServiceError(f"Empty Q&A response from {model_id}.")

    return QAResponse(
        case_id=case_id,
        question=question,
        answer=answer_text,
        model_used=model_id,
        latency_ms=_elapsed_ms(t0),
    )


def run_case_qa(
    case_id: str,
    question: str,
    *,
    data_store: DataStore = default_store,
) -> QAResponse:
    """Convenience entrypoint that loads prompt-safe case context and runs grounded Q&A."""
    safe_case = data_store.get_prompt_safe_case(case_id)
    if safe_case is None:
        raise KeyError(f"Case '{case_id}' not found.")

    account_id = str(safe_case.get("account_id") or "")
    primary_txn_id = safe_case.get("primary_txn_id")
    related_txn_ids = list(safe_case.get("related_txn_ids") or [])

    primary_txn = data_store.get_transaction(primary_txn_id) if primary_txn_id else None
    related_txns = data_store.get_transactions_by_ids(related_txn_ids)
    recent_txns = data_store.get_recent_account_transactions(account_id, limit=10) if account_id else []

    latest_triage = data_store.get_triage_result(case_id)
    assessment: Optional[FinGuardRiskAssessment] = None
    proposed_actions: list[ProposedAction] = []
    if isinstance(latest_triage, TriageResponse):
        assessment = latest_triage.assessment
        proposed_actions = list(latest_triage.proposed_actions)

    audit_log = [e for e in data_store.get_audit_log(case_id) if isinstance(e, AuditEntry)]

    return answer_qa(
        safe_case,
        assessment,
        question,
        recent_txns,
        primary_txn=primary_txn,
        related_txns=related_txns,
        proposed_actions=proposed_actions,
        audit_log=audit_log,
        data_store=data_store,
    )
