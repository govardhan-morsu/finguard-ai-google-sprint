"""In-memory data loader, anti-leakage sanitizer, and safe evidence store for FinGuard AI."""

from __future__ import annotations

import copy
import json
import re
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Optional

APP_DIR = Path(__file__).resolve().parent
BASE_DIR = APP_DIR.parent
DATA_DIR = BASE_DIR / "data"
EVIDENCE_DIR = BASE_DIR / "evidence"
UPLOADS_DIR = BASE_DIR / "uploads"
PROMPTS_DIR = BASE_DIR / "prompts"

IST = timezone(timedelta(hours=5, minutes=30))

ALLOWED_UPLOAD_EXTENSIONS: frozenset[str] = frozenset({".png", ".jpg", ".jpeg", ".pdf"})

GROUND_TRUTH_FIELDS: set[str] = {
    "ground_truth_label",
    "expected_risk_band",
    "expected_score_range",
    "expected_action",
    "fraud_pattern",
    "demo_role",
}

_SAFE_FILENAME_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,180}$")


def now_ist_iso() -> str:
    """Return the current timestamp formatted as an ISO-8601 IST (+05:30) string."""
    return datetime.now(IST).isoformat(timespec="seconds")


def strip_ground_truth(case: dict[str, Any]) -> dict[str, Any]:
    """Return a deep copy of a case dict with all anti-leakage ground-truth fields removed."""
    cleaned = copy.deepcopy(case)
    for field in GROUND_TRUTH_FIELDS:
        cleaned.pop(field, None)
    return cleaned


def _is_safe_single_filename(filename: str) -> bool:
    """Validate that filename is a strict single-segment name with no path traversal."""
    if not filename or "\x00" in filename:
        return False
    if "/" in filename or "\\" in filename:
        return False
    if filename in {".", ".."} or ".." in filename:
        return False
    path = Path(filename)
    if path.is_absolute() or path.name != filename:
        return False
    return bool(_SAFE_FILENAME_RE.match(filename))


def _sanitize_upload_filename(original_filename: str, prefix: str) -> str:
    """Build a safe, collision-resistant filename for an uploaded evidence file."""
    raw_name = Path(original_filename).name
    ext = Path(raw_name).suffix.lower()
    if ext not in ALLOWED_UPLOAD_EXTENSIONS:
        raise ValueError(
            f"Unsupported evidence extension '{ext or '(none)'}'. "
            f"Allowed: {', '.join(sorted(ALLOWED_UPLOAD_EXTENSIONS))}."
        )
    stem = re.sub(r"[^A-Za-z0-9_-]+", "_", Path(raw_name).stem).strip("._-") or "evidence"
    stem = stem[:64]
    token = uuid.uuid4().hex[:8]
    safe_prefix = re.sub(r"[^A-Za-z0-9_-]+", "_", prefix.lower()).strip("._-") or "custom"
    return f"{safe_prefix}_{token}_{stem}{ext}"


def _parse_timestamp_sort_key(txn: dict[str, Any]) -> tuple[float, str]:
    """Return a descending-friendly sort key for transaction timestamp_ist values."""
    ts = str(txn.get("timestamp_ist") or "")
    try:
        return (datetime.fromisoformat(ts).timestamp(), ts)
    except ValueError:
        return (0.0, ts)


class DataStore:
    """Loads synthetic FinGuard datasets and manages runtime custom cases, triage, and audit logs."""

    def __init__(
        self,
        data_dir: Path = DATA_DIR,
        evidence_dir: Path = EVIDENCE_DIR,
        uploads_dir: Path = UPLOADS_DIR,
        prompts_dir: Path = PROMPTS_DIR,
    ) -> None:
        self.data_dir = data_dir
        self.evidence_dir = evidence_dir
        self.uploads_dir = uploads_dir
        self.prompts_dir = prompts_dir

        self._seeded_transactions: list[dict[str, Any]] = []
        self._transactions_by_id: dict[str, dict[str, Any]] = {}
        self._transactions_by_account: dict[str, list[dict[str, Any]]] = {}

        self._seeded_cases: list[dict[str, Any]] = []
        self._custom_cases: list[dict[str, Any]] = []
        self._cases_by_id: dict[str, dict[str, Any]] = {}
        self._custom_counter: int = 0

        self._policy_rules: str = ""
        self._static_evidence_files: list[str] = []

        # Phase 2 runtime state containers keyed by case_id.
        self.triage_results: dict[str, Any] = {}
        self.audit_logs: dict[str, list[Any]] = {}

        self.reload()

    def reload(self) -> None:
        """Load synthetic JSON/Markdown datasets and index static evidence files."""
        txns_path = self.data_dir / "transactions.json"
        txns_raw = json.loads(txns_path.read_text(encoding="utf-8"))
        if isinstance(txns_raw, dict):
            txns_list = list(txns_raw.get("transactions", []))
        elif isinstance(txns_raw, list):
            txns_list = list(txns_raw)
        else:
            txns_list = []

        self._seeded_transactions = txns_list
        self._transactions_by_id = {}
        self._transactions_by_account = {}
        for txn in txns_list:
            txn_id = txn.get("txn_id")
            if txn_id:
                self._transactions_by_id[txn_id] = txn
            account_id = txn.get("account_id")
            if account_id:
                self._transactions_by_account.setdefault(account_id, []).append(txn)

        for account_txns in self._transactions_by_account.values():
            account_txns.sort(key=_parse_timestamp_sort_key, reverse=True)

        cases_path = self.data_dir / "dispute_cases.json"
        cases_raw = json.loads(cases_path.read_text(encoding="utf-8"))
        if isinstance(cases_raw, dict):
            cases_list = list(cases_raw.get("cases", []))
        elif isinstance(cases_raw, list):
            cases_list = list(cases_raw)
        else:
            cases_list = []

        self._seeded_cases = cases_list
        self._cases_by_id = {}
        for case in self._seeded_cases:
            case_id = case.get("case_id")
            if case_id:
                self._cases_by_id[case_id] = case
        for case in self._custom_cases:
            case_id = case.get("case_id")
            if case_id:
                self._cases_by_id[case_id] = case

        policy_path = self.data_dir / "policy_rules.md"
        self._policy_rules = policy_path.read_text(encoding="utf-8") if policy_path.is_file() else ""

        self._static_evidence_files = self.list_static_evidence_files()

    @property
    def transactions_count(self) -> int:
        return len(self._seeded_transactions)

    @property
    def cases_count(self) -> int:
        return len(self._seeded_cases) + len(self._custom_cases)

    @property
    def static_evidence_count(self) -> int:
        return len(self.list_static_evidence_files())

    def get_policy_rules(self) -> str:
        """Return the full synthetic policy rulebook text."""
        return self._policy_rules

    def list_cases(self) -> list[dict[str, Any]]:
        """Return deep copies of all seeded and custom dispute cases."""
        return [copy.deepcopy(c) for c in (*self._seeded_cases, *self._custom_cases)]

    def get_case(self, case_id: str) -> Optional[dict[str, Any]]:
        """Return a deep copy of a single case by ID, or None if not found."""
        case = self._cases_by_id.get(case_id)
        return copy.deepcopy(case) if case is not None else None

    def get_prompt_safe_case(self, case_id: str) -> Optional[dict[str, Any]]:
        """Return a copy of the case with all GROUND_TRUTH_FIELDS stripped for Gemini prompts."""
        case = self._cases_by_id.get(case_id)
        if case is None:
            return None
        return strip_ground_truth(case)

    def get_transaction(self, txn_id: str) -> Optional[dict[str, Any]]:
        """Return a deep copy of a transaction by txn_id, or None if not found."""
        txn = self._transactions_by_id.get(txn_id)
        return copy.deepcopy(txn) if txn is not None else None

    def get_transactions_by_ids(self, txn_ids: list[str]) -> list[dict[str, Any]]:
        """Return deep copies of transactions matching the given list of IDs in order."""
        found: list[dict[str, Any]] = []
        for txn_id in txn_ids:
            txn = self._transactions_by_id.get(txn_id)
            if txn is not None:
                found.append(copy.deepcopy(txn))
        return found

    def get_recent_account_transactions(self, account_id: str, limit: int = 10) -> list[dict[str, Any]]:
        """Return up to `limit` most recent transactions for an account, newest first."""
        if limit <= 0:
            return []
        account_txns = self._transactions_by_account.get(account_id, [])
        return [copy.deepcopy(txn) for txn in account_txns[:limit]]

    def list_static_evidence_files(self) -> list[str]:
        """List static evidence filenames inside evidence/ (excluding hidden files)."""
        if not self.evidence_dir.is_dir():
            return []
        files = [
            entry.name
            for entry in self.evidence_dir.iterdir()
            if entry.is_file() and not entry.name.startswith(".")
        ]
        files.sort()
        return files

    def get_evidence_urls(self, evidence_files: list[str]) -> list[str]:
        """Build API URLs for a case's attached evidence filenames."""
        return [f"/evidence/{fname}" for fname in evidence_files if _is_safe_single_filename(fname)]

    def resolve_evidence_path(self, filename: str) -> Optional[Path]:
        """Safely resolve an evidence filename inside evidence/ or uploads/, preventing path traversal."""
        if not _is_safe_single_filename(filename):
            return None

        for base_dir in (self.evidence_dir, self.uploads_dir):
            if not base_dir.is_dir():
                continue
            resolved_base = base_dir.resolve()
            candidate = (resolved_base / filename).resolve()
            if not candidate.is_relative_to(resolved_base):
                continue
            if candidate.parent != resolved_base:
                continue
            if candidate.is_file():
                return candidate
        return None

    def read_evidence_bytes(self, filename: str) -> Optional[tuple[bytes, str]]:
        """Read raw bytes and MIME type for an evidence filename if resolvable locally."""
        resolved = self.resolve_evidence_path(filename)
        if resolved is None or not resolved.is_file():
            return None
        ext = resolved.suffix.lower()
        mime_map = {
            ".png": "image/png",
            ".jpg": "image/jpeg",
            ".jpeg": "image/jpeg",
            ".pdf": "application/pdf",
        }
        return (resolved.read_bytes(), mime_map.get(ext, "application/octet-stream"))

    def add_custom_case(
        self,
        *,
        title: str,
        account_holder: str,
        amount_inr: float,
        merchant_name: str,
        customer_claim: str,
        segment: str = "Retail",
        channel: str = "CARD_POS",
        claimed_amount_inr: Optional[float] = None,
        evidence_filename: Optional[str] = None,
        evidence_bytes: Optional[bytes] = None,
    ) -> dict[str, Any]:
        """Create an in-memory custom dispute case and optionally store an uploaded evidence file."""
        self._custom_counter += 1
        seq = self._custom_counter
        case_id = f"CASE-CUSTOM-{seq:03d}"
        account_id = f"ACC-CUSTOM-{seq:03d}"
        txn_id = f"TXN-CUSTOM-{seq:03d}"
        timestamp = now_ist_iso()

        saved_files: list[str] = []
        if evidence_filename and evidence_bytes is not None:
            safe_name = _sanitize_upload_filename(evidence_filename, prefix=case_id)
            self.uploads_dir.mkdir(parents=True, exist_ok=True)
            resolved_uploads = self.uploads_dir.resolve()
            target_path = (resolved_uploads / safe_name).resolve()
            if not target_path.is_relative_to(resolved_uploads) or target_path.parent != resolved_uploads:
                raise ValueError("Invalid upload destination path.")
            target_path.write_bytes(evidence_bytes)
            saved_files.append(safe_name)

        effective_claimed = float(claimed_amount_inr) if claimed_amount_inr is not None else float(amount_inr)
        normalized_channel = channel.strip().upper() or "CARD_POS"
        normalized_segment = segment.strip() or "Retail"

        custom_txn: dict[str, Any] = {
            "txn_id": txn_id,
            "account_id": account_id,
            "account_holder": account_holder.strip(),
            "segment": normalized_segment,
            "timestamp_ist": timestamp,
            "amount_inr": float(amount_inr),
            "channel": normalized_channel,
            "merchant_name": merchant_name.strip(),
            "mcc": "5999",
            "mcc_category": "Custom Uploaded Dispute",
            "city": "Hyderabad",
            "device_id": f"DEV-CUSTOM-{seq:03d}",
            "ip_geo": "49.205.112.44 (Hyderabad, IN)",
            "status": "DISPUTED",
            "is_synthetic": True,
        }
        self._transactions_by_id[txn_id] = custom_txn
        self._transactions_by_account.setdefault(account_id, []).insert(0, custom_txn)

        case_record: dict[str, Any] = {
            "case_id": case_id,
            "title": title.strip(),
            "account_id": account_id,
            "account_holder": account_holder.strip(),
            "segment": normalized_segment,
            "primary_txn_id": txn_id,
            "related_txn_ids": [txn_id],
            "channel": normalized_channel,
            "amount_inr": float(amount_inr),
            "claimed_amount_inr": effective_claimed,
            "merchant_name": merchant_name.strip(),
            "timestamp_ist": timestamp,
            "customer_claim": customer_claim.strip(),
            "evidence_files": saved_files,
            "is_synthetic": True,
            "is_custom": True,
        }

        self._custom_cases.append(case_record)
        self._cases_by_id[case_id] = case_record
        return copy.deepcopy(case_record)

    def load_prompt(self, filename: str) -> str:
        """Read a prompt template or JSON schema file safely from prompts/."""
        if not _is_safe_single_filename(filename):
            raise ValueError(f"Invalid prompt filename: {filename!r}")
        resolved_prompts = self.prompts_dir.resolve()
        target = (resolved_prompts / filename).resolve()
        if not target.is_relative_to(resolved_prompts) or target.parent != resolved_prompts:
            raise ValueError(f"Prompt path escapes prompts directory: {filename!r}")
        if not target.is_file():
            raise FileNotFoundError(f"Prompt file not found: {filename}")
        return target.read_text(encoding="utf-8")

    def load_prompt_json(self, filename: str) -> Any:
        """Read and parse a JSON file safely from prompts/."""
        return json.loads(self.load_prompt(filename))

    def save_triage_result(self, case_id: str, result: Any) -> None:
        """Store the latest triage result in memory for a case."""
        self.triage_results[case_id] = result

    def get_triage_result(self, case_id: str) -> Optional[Any]:
        """Retrieve the latest stored triage result for a case, if any."""
        return self.triage_results.get(case_id)

    def append_audit_entry(self, case_id: str, entry: Any) -> None:
        """Append an audit log entry in memory for a case."""
        self.audit_logs.setdefault(case_id, []).append(entry)

    def get_audit_log(self, case_id: str) -> list[Any]:
        """Return a shallow copy of the in-memory audit log for a case."""
        return list(self.audit_logs.get(case_id, []))


store = DataStore()


def get_prompt_safe_case(case_id: str) -> Optional[dict[str, Any]]:
    return store.get_prompt_safe_case(case_id)


def resolve_evidence_path(filename: str) -> Optional[Path]:
    return store.resolve_evidence_path(filename)


def get_recent_account_transactions(account_id: str, limit: int = 10) -> list[dict[str, Any]]:
    return store.get_recent_account_transactions(account_id, limit=limit)


def add_custom_case(**kwargs: Any) -> dict[str, Any]:
    return store.add_custom_case(**kwargs)


def load_prompt(filename: str) -> str:
    return store.load_prompt(filename)
