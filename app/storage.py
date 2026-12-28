"""3-Tier Storage Backend (Cloud Firestore + GCS and SQLite + Local Disk) for FinGuard AI v2.0."""

from __future__ import annotations

import copy
import hashlib
import json
import logging
import mimetypes
import os
import re
import shutil
import sqlite3
import tempfile
import threading
import time
import uuid
from abc import ABC, abstractmethod
from datetime import datetime
from pathlib import Path
from typing import Any, Optional

from .data_store import (
    ALLOWED_UPLOAD_EXTENSIONS,
    BASE_DIR,
    DATA_DIR,
    EVIDENCE_DIR,
    PROMPTS_DIR,
    UPLOADS_DIR,
    _is_safe_single_filename,
    _parse_timestamp_sort_key,
    _sanitize_upload_filename,
    now_ist_iso,
    strip_ground_truth,
)
from .schemas import AuditEntry, TriageResponse

logger = logging.getLogger("finguard.storage")

SEED_SENTINEL_VERSION = "seed_v2_2026_12_28"
MAX_FIRESTORE_BATCH_OPS = 350

STATIC_MIME_TYPES: dict[str, str] = {
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".pdf": "application/pdf",
}


def _infer_mime_type(filename: str) -> str:
    ext = Path(filename).suffix.lower()
    return STATIC_MIME_TYPES.get(ext) or mimetypes.guess_type(filename)[0] or "application/octet-stream"


def _infer_baseline_doc_type(filename: str) -> str:
    lower = filename.lower()
    if "statement" in lower:
        return "Bank Statement"
    if "upi" in lower or "collect" in lower or "screenshot" in lower:
        return "UPI Payment Screenshot"
    if "hotel" in lower or "boarding" in lower or "flight" in lower or "folio" in lower:
        return "Travel / Hotel Invoice"
    return "Receipt / Invoice"


def _load_seed_bundle(
    data_dir: Path = DATA_DIR,
    evidence_dir: Path = EVIDENCE_DIR,
) -> tuple[list[dict[str, Any]], list[dict[str, Any]], list[dict[str, Any]], str]:
    """Load baseline transactions (304), dispute cases (12), evidence metadata (6), and policy rules."""
    txns_path = data_dir / "transactions.json"
    txns_raw = json.loads(txns_path.read_text(encoding="utf-8"))
    txns_list = list(txns_raw.get("transactions", [])) if isinstance(txns_raw, dict) else list(txns_raw)
    baseline_txns: list[dict[str, Any]] = []
    for item in txns_list:
        rec = dict(item)
        rec["is_synthetic"] = True
        rec["is_custom"] = False
        baseline_txns.append(rec)

    cases_path = data_dir / "dispute_cases.json"
    cases_raw = json.loads(cases_path.read_text(encoding="utf-8"))
    cases_list = list(cases_raw.get("cases", [])) if isinstance(cases_raw, dict) else list(cases_raw)
    baseline_cases: list[dict[str, Any]] = []
    for item in cases_list:
        rec = dict(item)
        rec["is_synthetic"] = True
        rec["is_custom"] = False
        baseline_cases.append(rec)

    baseline_evidences: list[dict[str, Any]] = []
    if evidence_dir.is_dir():
        ev_files = sorted(
            entry for entry in evidence_dir.iterdir() if entry.is_file() and not entry.name.startswith(".")
        )
        for idx, entry in enumerate(ev_files, start=1):
            raw = entry.read_bytes()
            sha256_hex = hashlib.sha256(raw).hexdigest()
            baseline_evidences.append(
                {
                    "evidence_id": f"EVID-BASE-{idx:03d}",
                    "filename": entry.name,
                    "original_name": entry.name,
                    "mime_type": _infer_mime_type(entry.name),
                    "size_bytes": len(raw),
                    "sha256": sha256_hex,
                    "doc_type": _infer_baseline_doc_type(entry.name),
                    "notes": "Baseline FinGuard reference evidence artifact",
                    "uploaded_at_ist": "2026-12-23T09:00:00+05:30",
                    "url": f"/evidence/{entry.name}",
                    "is_custom": False,
                }
            )

    policy_path = data_dir / "policy_rules.md"
    policy_rules = policy_path.read_text(encoding="utf-8") if policy_path.is_file() else ""
    return baseline_txns, baseline_cases, baseline_evidences, policy_rules


def _serialize_triage_response(result: Any) -> dict[str, Any]:
    if hasattr(result, "model_dump"):
        return result.model_dump()
    if isinstance(result, dict):
        return copy.deepcopy(result)
    raise TypeError(f"Unsupported triage result type: {type(result)!r}")


def _deserialize_triage_response(payload: Optional[dict[str, Any]]) -> Optional[TriageResponse]:
    if not payload:
        return None
    return TriageResponse.model_validate(payload)


def _serialize_audit_entry(entry: Any) -> dict[str, Any]:
    if hasattr(entry, "model_dump"):
        return entry.model_dump()
    if isinstance(entry, dict):
        return copy.deepcopy(entry)
    raise TypeError(f"Unsupported audit entry type: {type(entry)!r}")


def _deserialize_audit_entry(payload: dict[str, Any]) -> AuditEntry:
    return AuditEntry.model_validate(payload)


class StorageBackend(ABC):
    """Abstract 3-tier persistence backend supporting baseline seed data + isolated per-user workspaces."""

    backend_name: str = "abstract"

    def __init__(
        self,
        *,
        data_dir: Path = DATA_DIR,
        evidence_dir: Path = EVIDENCE_DIR,
        prompts_dir: Path = PROMPTS_DIR,
    ) -> None:
        self.data_dir = data_dir
        self.evidence_dir = evidence_dir
        self.prompts_dir = prompts_dir
        (
            self._baseline_txns,
            self._baseline_cases,
            self._baseline_evidences,
            self._policy_rules,
        ) = _load_seed_bundle(data_dir=data_dir, evidence_dir=evidence_dir)

        self._baseline_txns_by_id: dict[str, dict[str, Any]] = {
            str(t["txn_id"]): t for t in self._baseline_txns if t.get("txn_id")
        }
        self._baseline_txns_by_account: dict[str, list[dict[str, Any]]] = {}
        for t in self._baseline_txns:
            acc = str(t.get("account_id") or "")
            if acc:
                self._baseline_txns_by_account.setdefault(acc, []).append(t)
        for acc_list in self._baseline_txns_by_account.values():
            acc_list.sort(key=_parse_timestamp_sort_key, reverse=True)

        self._baseline_cases_by_id: dict[str, dict[str, Any]] = {
            str(c["case_id"]): c for c in self._baseline_cases if c.get("case_id")
        }
        self._baseline_evidences_by_name: dict[str, dict[str, Any]] = {
            str(e["filename"]): e for e in self._baseline_evidences if e.get("filename")
        }

    @property
    @abstractmethod
    def gcs_bucket_configured(self) -> bool:
        raise NotImplementedError

    @property
    def baseline_cases_count(self) -> int:
        return len(self._baseline_cases)

    @property
    def baseline_transactions_count(self) -> int:
        return len(self._baseline_txns)

    @property
    def baseline_evidences_count(self) -> int:
        return len(self._baseline_evidences)

    def get_policy_rules(self) -> str:
        return self._policy_rules

    def load_prompt(self, filename: str) -> str:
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
        return json.loads(self.load_prompt(filename))

    def is_baseline_evidence(self, filename: str) -> bool:
        return _is_safe_single_filename(filename) and filename in self._baseline_evidences_by_name

    def resolve_static_evidence_path(self, filename: str) -> Optional[Path]:
        if not _is_safe_single_filename(filename):
            return None
        if not self.evidence_dir.is_dir():
            return None
        resolved_base = self.evidence_dir.resolve()
        candidate = (resolved_base / filename).resolve()
        if not candidate.is_relative_to(resolved_base) or candidate.parent != resolved_base:
            return None
        return candidate if candidate.is_file() else None

    def read_static_evidence_bytes(self, filename: str) -> Optional[tuple[bytes, str]]:
        path = self.resolve_static_evidence_path(filename)
        if path is None:
            return None
        return (path.read_bytes(), _infer_mime_type(path.name))

    def list_baseline_transactions(self) -> list[dict[str, Any]]:
        return [copy.deepcopy(t) for t in self._baseline_txns]

    def list_baseline_cases(self) -> list[dict[str, Any]]:
        return [copy.deepcopy(c) for c in self._baseline_cases]

    def list_baseline_evidences(self) -> list[dict[str, Any]]:
        return [copy.deepcopy(e) for e in self._baseline_evidences]

    # --- User Management ---

    @abstractmethod
    def create_user(self, user_record: dict[str, Any]) -> dict[str, Any]:
        raise NotImplementedError

    @abstractmethod
    def get_user_by_email(self, email: str) -> Optional[dict[str, Any]]:
        raise NotImplementedError

    @abstractmethod
    def get_user_by_id(self, user_id: str) -> Optional[dict[str, Any]]:
        raise NotImplementedError

    # --- User Transactions ---

    @abstractmethod
    def upsert_user_transactions(self, user_id: str, txns: list[dict[str, Any]]) -> list[dict[str, Any]]:
        raise NotImplementedError

    @abstractmethod
    def list_user_transactions(self, user_id: str) -> list[dict[str, Any]]:
        raise NotImplementedError

    @abstractmethod
    def get_user_transaction(self, user_id: str, txn_id: str) -> Optional[dict[str, Any]]:
        raise NotImplementedError

    # --- User Evidences ---

    @abstractmethod
    def save_user_evidence(
        self,
        user_id: str,
        *,
        original_name: str,
        raw_bytes: bytes,
        doc_type: str = "Receipt / Invoice",
        notes: str = "",
        prefix: str = "evid",
    ) -> dict[str, Any]:
        raise NotImplementedError

    @abstractmethod
    def list_user_evidences(self, user_id: str) -> list[dict[str, Any]]:
        raise NotImplementedError

    @abstractmethod
    def get_user_evidence_meta(self, user_id: str, filename: str) -> Optional[dict[str, Any]]:
        raise NotImplementedError

    @abstractmethod
    def read_user_evidence_bytes(self, user_id: str, filename: str) -> Optional[tuple[bytes, str]]:
        raise NotImplementedError

    # --- User Cases & Overrides ---

    @abstractmethod
    def save_user_case(self, user_id: str, case_record: dict[str, Any]) -> dict[str, Any]:
        raise NotImplementedError

    @abstractmethod
    def list_user_cases(self, user_id: str) -> list[dict[str, Any]]:
        raise NotImplementedError

    @abstractmethod
    def get_user_case(self, user_id: str, case_id: str) -> Optional[dict[str, Any]]:
        raise NotImplementedError

    @abstractmethod
    def get_user_case_overrides(self, user_id: str) -> dict[str, list[str]]:
        raise NotImplementedError

    @abstractmethod
    def add_case_evidence_override(
        self, user_id: str, case_id: str, filenames: list[str]
    ) -> list[str]:
        raise NotImplementedError

    # --- Triage, Audit & Q&A ---

    @abstractmethod
    def save_user_triage(self, user_id: str, case_id: str, result: Any) -> None:
        raise NotImplementedError

    @abstractmethod
    def get_user_triage(self, user_id: str, case_id: str) -> Optional[TriageResponse]:
        raise NotImplementedError

    @abstractmethod
    def get_all_user_triage_Map(self, user_id: str) -> dict[str, TriageResponse]:
        raise NotImplementedError

    @abstractmethod
    def append_user_audit_entry(self, user_id: str, case_id: str, entry: Any) -> None:
        raise NotImplementedError

    @abstractmethod
    def get_user_audit_log(self, user_id: str, case_id: str) -> list[AuditEntry]:
        raise NotImplementedError

    @abstractmethod
    def append_user_qa_message(self, user_id: str, case_id: str, message: dict[str, Any]) -> None:
        raise NotImplementedError

    @abstractmethod
    def get_user_qa_messages(self, user_id: str, case_id: str) -> list[dict[str, Any]]:
        raise NotImplementedError

    @abstractmethod
    def reset_user_workspace(self, user_id: str) -> dict[str, int]:
        raise NotImplementedError

    def close(self) -> None:
        """Release any open local file/DB handles."""
        return None


# ===========================================================================
# Writable-or-/tmp Directory Resolution (Container Non-Root Safety)
# ===========================================================================


def _ensure_writable_dir(preferred_dir: Path, fallback_subdir: str) -> Path:
    """Ensure preferred_dir is creatable and writable; fall back to /tmp/finguard_v2/<subdir> on OSError."""
    try:
        preferred_dir.mkdir(parents=True, exist_ok=True)
        with tempfile.NamedTemporaryFile(dir=preferred_dir, prefix=".fg_write_probe_", delete=True):
            pass
        return preferred_dir
    except OSError as exc:
        fallback_dir = Path(tempfile.gettempdir()) / "finguard_v2" / fallback_subdir
        fallback_dir.mkdir(parents=True, exist_ok=True)
        logger.warning(
            "Storage path '%s' is not writable (%s); falling back to '%s'.",
            preferred_dir,
            exc,
            fallback_dir,
        )
        return fallback_dir


def _resolve_writable_db_path(explicit_db_path: Optional[Path] = None) -> Path:
    """Resolve SQLite DB path from explicit arg, SQLITE_DB_PATH, or BASE_DIR/.local_data, with /tmp fallback."""
    env_db = os.environ.get("SQLITE_DB_PATH", "").strip()
    preferred = (
        Path(explicit_db_path)
        if explicit_db_path is not None
        else (Path(env_db) if env_db else (BASE_DIR / ".local_data" / "finguard_v2.db"))
    )
    writable_parent = _ensure_writable_dir(preferred.parent, "data")
    return writable_parent / preferred.name


def _resolve_writable_uploads_dir(explicit_uploads_dir: Optional[Path] = None) -> Path:
    """Resolve uploads directory from explicit arg, FINGUARD_UPLOADS_DIR, or UPLOADS_DIR, with /tmp fallback."""
    env_uploads = os.environ.get("FINGUARD_UPLOADS_DIR", "").strip()
    preferred = (
        Path(explicit_uploads_dir)
        if explicit_uploads_dir is not None
        else (Path(env_uploads) if env_uploads else UPLOADS_DIR)
    )
    return _ensure_writable_dir(preferred, "uploads")


# ===========================================================================
# SQLite + Local Disk Backend (Offline Dev & Smoke Tests)
# ===========================================================================


class SQLiteLocalBackend(StorageBackend):
    """Thread-safe WAL-mode SQLite + local disk persistence backend."""

    backend_name = "sqlite"

    def __init__(
        self,
        *,
        db_path: Optional[Path] = None,
        uploads_dir: Optional[Path] = None,
        data_dir: Path = DATA_DIR,
        evidence_dir: Path = EVIDENCE_DIR,
        prompts_dir: Path = PROMPTS_DIR,
    ) -> None:
        super().__init__(data_dir=data_dir, evidence_dir=evidence_dir, prompts_dir=prompts_dir)
        self.db_path = _resolve_writable_db_path(db_path)
        self.uploads_dir = _resolve_writable_uploads_dir(uploads_dir)

        self._lock = threading.RLock()
        self._conn = sqlite3.connect(str(self.db_path), check_same_thread=False, timeout=30.0)
        self._conn.row_factory = sqlite3.Row
        with self._lock:
            self._conn.execute("PRAGMA journal_mode=WAL;")
            self._conn.execute("PRAGMA synchronous=NORMAL;")
            self._conn.execute("PRAGMA foreign_keys=ON;")
            self._init_schema_and_seed()

    @property
    def gcs_bucket_configured(self) -> bool:
        return False

    def _init_schema_and_seed(self) -> None:
        cur = self._conn.cursor()
        cur.executescript(
            """
            CREATE TABLE IF NOT EXISTS system_meta (
                key TEXT PRIMARY KEY,
                value_json TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS baseline_transactions (
                txn_id TEXT PRIMARY KEY,
                account_id TEXT NOT NULL,
                timestamp_ist TEXT NOT NULL,
                payload_json TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_base_txns_acc ON baseline_transactions(account_id);

            CREATE TABLE IF NOT EXISTS baseline_cases (
                case_id TEXT PRIMARY KEY,
                seq_order INTEGER NOT NULL,
                payload_json TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS baseline_evidences (
                filename TEXT PRIMARY KEY,
                seq_order INTEGER NOT NULL,
                payload_json TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS users (
                user_id TEXT PRIMARY KEY,
                email TEXT UNIQUE NOT NULL,
                password_hash TEXT NOT NULL,
                display_name TEXT NOT NULL,
                organization TEXT NOT NULL,
                is_demo INTEGER NOT NULL,
                privacy_consent_accepted INTEGER NOT NULL,
                privacy_policy_version TEXT NOT NULL,
                privacy_consented_at_ist TEXT NOT NULL,
                created_at_ist TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS user_transactions (
                created_seq INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id TEXT NOT NULL,
                txn_id TEXT NOT NULL,
                account_id TEXT NOT NULL,
                timestamp_ist TEXT NOT NULL,
                payload_json TEXT NOT NULL,
                UNIQUE(user_id, txn_id)
            );
            CREATE INDEX IF NOT EXISTS idx_user_txns_uid_acc ON user_transactions(user_id, account_id);

            CREATE TABLE IF NOT EXISTS user_evidences (
                created_seq INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id TEXT NOT NULL,
                filename TEXT NOT NULL,
                evidence_id TEXT NOT NULL,
                local_rel_path TEXT NOT NULL,
                payload_json TEXT NOT NULL,
                UNIQUE(user_id, filename)
            );

            CREATE TABLE IF NOT EXISTS user_cases (
                created_seq INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id TEXT NOT NULL,
                case_id TEXT NOT NULL,
                payload_json TEXT NOT NULL,
                UNIQUE(user_id, case_id)
            );

            CREATE TABLE IF NOT EXISTS user_case_overrides (
                user_id TEXT NOT NULL,
                case_id TEXT NOT NULL,
                extra_evidence_json TEXT NOT NULL,
                updated_at_ist TEXT NOT NULL,
                PRIMARY KEY(user_id, case_id)
            );

            CREATE TABLE IF NOT EXISTS user_triage_runs (
                user_id TEXT NOT NULL,
                case_id TEXT NOT NULL,
                updated_at_ist TEXT NOT NULL,
                payload_json TEXT NOT NULL,
                PRIMARY KEY(user_id, case_id)
            );

            CREATE TABLE IF NOT EXISTS user_audit_logs (
                seq INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id TEXT NOT NULL,
                case_id TEXT NOT NULL,
                entry_id TEXT NOT NULL,
                timestamp_ist TEXT NOT NULL,
                payload_json TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_user_audit_uid_case ON user_audit_logs(user_id, case_id);

            CREATE TABLE IF NOT EXISTS user_qa_messages (
                seq INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id TEXT NOT NULL,
                case_id TEXT NOT NULL,
                msg_id TEXT NOT NULL,
                timestamp_ist TEXT NOT NULL,
                payload_json TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_user_qa_uid_case ON user_qa_messages(user_id, case_id);
            """
        )

        row = cur.execute("SELECT value_json FROM system_meta WHERE key = 'seed_v2'").fetchone()
        if row is None:
            cur.executemany(
                """
                INSERT OR REPLACE INTO baseline_transactions (txn_id, account_id, timestamp_ist, payload_json)
                VALUES (?, ?, ?, ?)
                """,
                [
                    (
                        str(t["txn_id"]),
                        str(t.get("account_id") or ""),
                        str(t.get("timestamp_ist") or ""),
                        json.dumps(t, ensure_ascii=False),
                    )
                    for t in self._baseline_txns
                ],
            )
            cur.executemany(
                """
                INSERT OR REPLACE INTO baseline_cases (case_id, seq_order, payload_json)
                VALUES (?, ?, ?)
                """,
                [
                    (str(c["case_id"]), idx, json.dumps(c, ensure_ascii=False))
                    for idx, c in enumerate(self._baseline_cases)
                ],
            )
            cur.executemany(
                """
                INSERT OR REPLACE INTO baseline_evidences (filename, seq_order, payload_json)
                VALUES (?, ?, ?)
                """,
                [
                    (str(e["filename"]), idx, json.dumps(e, ensure_ascii=False))
                    for idx, e in enumerate(self._baseline_evidences)
                ],
            )
            cur.execute(
                "INSERT OR REPLACE INTO system_meta (key, value_json) VALUES ('seed_v2', ?)",
                (
                    json.dumps(
                        {
                            "version": SEED_SENTINEL_VERSION,
                            "seeded_at_ist": now_ist_iso(),
                            "transactions": len(self._baseline_txns),
                            "cases": len(self._baseline_cases),
                            "evidences": len(self._baseline_evidences),
                        }
                    ),
                ),
            )
        self._conn.commit()

    @staticmethod
    def _row_to_user(row: Optional[sqlite3.Row]) -> Optional[dict[str, Any]]:
        if row is None:
            return None
        return {
            "user_id": row["user_id"],
            "email": row["email"],
            "password_hash": row["password_hash"],
            "display_name": row["display_name"],
            "organization": row["organization"],
            "is_demo": bool(row["is_demo"]),
            "privacy_consent_accepted": bool(row["privacy_consent_accepted"]),
            "privacy_policy_version": row["privacy_policy_version"],
            "privacy_consented_at_ist": row["privacy_consented_at_ist"],
            "created_at_ist": row["created_at_ist"],
        }

    def create_user(self, user_record: dict[str, Any]) -> dict[str, Any]:
        email_norm = str(user_record["email"]).strip().lower()
        rec = dict(user_record)
        rec["email"] = email_norm
        with self._lock:
            existing = self._conn.execute(
                "SELECT user_id FROM users WHERE email = ?", (email_norm,)
            ).fetchone()
            if existing is not None:
                raise ValueError(f"An account with email '{email_norm}' already exists.")
            self._conn.execute(
                """
                INSERT INTO users (
                    user_id, email, password_hash, display_name, organization,
                    is_demo, privacy_consent_accepted, privacy_policy_version,
                    privacy_consented_at_ist, created_at_ist
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    rec["user_id"],
                    rec["email"],
                    rec["password_hash"],
                    rec["display_name"],
                    rec.get("organization", ""),
                    1 if rec.get("is_demo") else 0,
                    1 if rec.get("privacy_consent_accepted") else 0,
                    rec["privacy_policy_version"],
                    rec["privacy_consented_at_ist"],
                    rec["created_at_ist"],
                ),
            )
            self._conn.commit()
        return rec

    def get_user_by_email(self, email: str) -> Optional[dict[str, Any]]:
        email_norm = email.strip().lower()
        with self._lock:
            row = self._conn.execute("SELECT * FROM users WHERE email = ?", (email_norm,)).fetchone()
        return self._row_to_user(row)

    def get_user_by_id(self, user_id: str) -> Optional[dict[str, Any]]:
        with self._lock:
            row = self._conn.execute("SELECT * FROM users WHERE user_id = ?", (user_id,)).fetchone()
        return self._row_to_user(row)

    def upsert_user_transactions(self, user_id: str, txns: list[dict[str, Any]]) -> list[dict[str, Any]]:
        saved: list[dict[str, Any]] = []
        with self._lock:
            for item in txns:
                rec = copy.deepcopy(item)
                rec["is_custom"] = True
                rec["is_synthetic"] = True
                self._conn.execute(
                    """
                    INSERT INTO user_transactions (user_id, txn_id, account_id, timestamp_ist, payload_json)
                    VALUES (?, ?, ?, ?, ?)
                    ON CONFLICT(user_id, txn_id) DO UPDATE SET
                        account_id = excluded.account_id,
                        timestamp_ist = excluded.timestamp_ist,
                        payload_json = excluded.payload_json
                    """,
                    (
                        user_id,
                        str(rec["txn_id"]),
                        str(rec["account_id"]),
                        str(rec["timestamp_ist"]),
                        json.dumps(rec, ensure_ascii=False),
                    ),
                )
                saved.append(rec)
            self._conn.commit()
        return saved

    def list_user_transactions(self, user_id: str) -> list[dict[str, Any]]:
        with self._lock:
            rows = self._conn.execute(
                "SELECT payload_json FROM user_transactions WHERE user_id = ? ORDER BY created_seq DESC",
                (user_id,),
            ).fetchall()
        txns = [json.loads(r["payload_json"]) for r in rows]
        txns.sort(key=_parse_timestamp_sort_key, reverse=True)
        return txns

    def get_user_transaction(self, user_id: str, txn_id: str) -> Optional[dict[str, Any]]:
        with self._lock:
            row = self._conn.execute(
                "SELECT payload_json FROM user_transactions WHERE user_id = ? AND txn_id = ?",
                (user_id, txn_id),
            ).fetchone()
        return json.loads(row["payload_json"]) if row is not None else None

    def _safe_user_upload_dir(self, user_id: str) -> Path:
        safe_uid = re.sub(r"[^A-Za-z0-9_-]+", "_", user_id).strip("._-") or "user"
        resolved_root = self.uploads_dir.resolve()
        user_dir = (resolved_root / safe_uid).resolve()
        if not user_dir.is_relative_to(resolved_root):
            raise ValueError("Invalid user upload directory.")
        user_dir.mkdir(parents=True, exist_ok=True)
        return user_dir

    def save_user_evidence(
        self,
        user_id: str,
        *,
        original_name: str,
        raw_bytes: bytes,
        doc_type: str = "Receipt / Invoice",
        notes: str = "",
        prefix: str = "evid",
    ) -> dict[str, Any]:
        safe_filename = _sanitize_upload_filename(original_name, prefix=prefix)
        user_dir = self._safe_user_upload_dir(user_id)
        target_path = (user_dir / safe_filename).resolve()
        if not target_path.is_relative_to(user_dir) or target_path.parent != user_dir:
            raise ValueError("Invalid evidence destination path.")
        target_path.write_bytes(raw_bytes)

        sha256_hex = hashlib.sha256(raw_bytes).hexdigest()
        mime_type = _infer_mime_type(safe_filename)
        evidence_id = f"EVID-{uuid.uuid4().hex[:8].upper()}"
        uploaded_at = now_ist_iso()
        rel_path = str(target_path.relative_to(self.uploads_dir.resolve()))

        meta: dict[str, Any] = {
            "evidence_id": evidence_id,
            "filename": safe_filename,
            "original_name": Path(original_name).name,
            "mime_type": mime_type,
            "size_bytes": len(raw_bytes),
            "sha256": sha256_hex,
            "doc_type": doc_type.strip() or "Receipt / Invoice",
            "notes": notes.strip(),
            "uploaded_at_ist": uploaded_at,
            "url": f"/evidence/{safe_filename}",
            "is_custom": True,
        }
        with self._lock:
            self._conn.execute(
                """
                INSERT OR REPLACE INTO user_evidences
                (user_id, filename, evidence_id, local_rel_path, payload_json)
                VALUES (?, ?, ?, ?, ?)
                """,
                (user_id, safe_filename, evidence_id, rel_path, json.dumps(meta, ensure_ascii=False)),
            )
            self._conn.commit()
        return meta

    def list_user_evidences(self, user_id: str) -> list[dict[str, Any]]:
        with self._lock:
            rows = self._conn.execute(
                "SELECT payload_json FROM user_evidences WHERE user_id = ? ORDER BY created_seq DESC",
                (user_id,),
            ).fetchall()
        return [json.loads(r["payload_json"]) for r in rows]

    def get_user_evidence_meta(self, user_id: str, filename: str) -> Optional[dict[str, Any]]:
        if not _is_safe_single_filename(filename):
            return None
        with self._lock:
            row = self._conn.execute(
                "SELECT payload_json FROM user_evidences WHERE user_id = ? AND filename = ?",
                (user_id, filename),
            ).fetchone()
        return json.loads(row["payload_json"]) if row is not None else None

    def read_user_evidence_bytes(self, user_id: str, filename: str) -> Optional[tuple[bytes, str]]:
        if not _is_safe_single_filename(filename):
            return None
        with self._lock:
            row = self._conn.execute(
                "SELECT local_rel_path, payload_json FROM user_evidences WHERE user_id = ? AND filename = ?",
                (user_id, filename),
            ).fetchone()
        if row is None:
            return None
        meta = json.loads(row["payload_json"])
        resolved_root = self.uploads_dir.resolve()
        candidate = (resolved_root / row["local_rel_path"]).resolve()
        if not candidate.is_relative_to(resolved_root) or not candidate.is_file():
            return None
        return (candidate.read_bytes(), str(meta.get("mime_type") or _infer_mime_type(filename)))

    def save_user_case(self, user_id: str, case_record: dict[str, Any]) -> dict[str, Any]:
        rec = copy.deepcopy(case_record)
        rec["is_custom"] = True
        rec["is_synthetic"] = True
        with self._lock:
            self._conn.execute(
                """
                INSERT INTO user_cases (user_id, case_id, payload_json)
                VALUES (?, ?, ?)
                ON CONFLICT(user_id, case_id) DO UPDATE SET payload_json = excluded.payload_json
                """,
                (user_id, str(rec["case_id"]), json.dumps(rec, ensure_ascii=False)),
            )
            self._conn.commit()
        return rec

    def list_user_cases(self, user_id: str) -> list[dict[str, Any]]:
        with self._lock:
            rows = self._conn.execute(
                "SELECT payload_json FROM user_cases WHERE user_id = ? ORDER BY created_seq DESC",
                (user_id,),
            ).fetchall()
        return [json.loads(r["payload_json"]) for r in rows]

    def get_user_case(self, user_id: str, case_id: str) -> Optional[dict[str, Any]]:
        with self._lock:
            row = self._conn.execute(
                "SELECT payload_json FROM user_cases WHERE user_id = ? AND case_id = ?",
                (user_id, case_id),
            ).fetchone()
        return json.loads(row["payload_json"]) if row is not None else None

    def get_user_case_overrides(self, user_id: str) -> dict[str, list[str]]:
        with self._lock:
            rows = self._conn.execute(
                "SELECT case_id, extra_evidence_json FROM user_case_overrides WHERE user_id = ?",
                (user_id,),
            ).fetchall()
        return {str(r["case_id"]): list(json.loads(r["extra_evidence_json"])) for r in rows}

    def add_case_evidence_override(
        self, user_id: str, case_id: str, filenames: list[str]
    ) -> list[str]:
        with self._lock:
            row = self._conn.execute(
                "SELECT extra_evidence_json FROM user_case_overrides WHERE user_id = ? AND case_id = ?",
                (user_id, case_id),
            ).fetchone()
            existing: list[str] = list(json.loads(row["extra_evidence_json"])) if row else []
            for fname in filenames:
                if fname not in existing:
                    existing.append(fname)
            self._conn.execute(
                """
                INSERT INTO user_case_overrides (user_id, case_id, extra_evidence_json, updated_at_ist)
                VALUES (?, ?, ?, ?)
                ON CONFLICT(user_id, case_id) DO UPDATE SET
                    extra_evidence_json = excluded.extra_evidence_json,
                    updated_at_ist = excluded.updated_at_ist
                """,
                (user_id, case_id, json.dumps(existing, ensure_ascii=False), now_ist_iso()),
            )
            self._conn.commit()
        return existing

    def save_user_triage(self, user_id: str, case_id: str, result: Any) -> None:
        data = _serialize_triage_response(result)
        with self._lock:
            self._conn.execute(
                """
                INSERT INTO user_triage_runs (user_id, case_id, updated_at_ist, payload_json)
                VALUES (?, ?, ?, ?)
                ON CONFLICT(user_id, case_id) DO UPDATE SET
                    updated_at_ist = excluded.updated_at_ist,
                    payload_json = excluded.payload_json
                """,
                (user_id, case_id, now_ist_iso(), json.dumps(data, ensure_ascii=False)),
            )
            self._conn.commit()

    def get_user_triage(self, user_id: str, case_id: str) -> Optional[TriageResponse]:
        with self._lock:
            row = self._conn.execute(
                "SELECT payload_json FROM user_triage_runs WHERE user_id = ? AND case_id = ?",
                (user_id, case_id),
            ).fetchone()
        if row is None:
            return None
        return _deserialize_triage_response(json.loads(row["payload_json"]))

    def get_all_user_triage_Map(self, user_id: str) -> dict[str, TriageResponse]:
        with self._lock:
            rows = self._conn.execute(
                "SELECT case_id, payload_json FROM user_triage_runs WHERE user_id = ?",
                (user_id,),
            ).fetchall()
        out: dict[str, TriageResponse] = {}
        for r in rows:
            parsed = _deserialize_triage_response(json.loads(r["payload_json"]))
            if parsed is not None:
                out[str(r["case_id"])] = parsed
        return out

    def append_user_audit_entry(self, user_id: str, case_id: str, entry: Any) -> None:
        data = _serialize_audit_entry(entry)
        with self._lock:
            self._conn.execute(
                """
                INSERT INTO user_audit_logs (user_id, case_id, entry_id, timestamp_ist, payload_json)
                VALUES (?, ?, ?, ?, ?)
                """,
                (
                    user_id,
                    case_id,
                    str(data.get("entry_id") or f"AUD-{uuid.uuid4().hex[:8].upper()}"),
                    str(data.get("timestamp_ist") or now_ist_iso()),
                    json.dumps(data, ensure_ascii=False),
                ),
            )
            self._conn.commit()

    def get_user_audit_log(self, user_id: str, case_id: str) -> list[AuditEntry]:
        with self._lock:
            rows = self._conn.execute(
                "SELECT payload_json FROM user_audit_logs WHERE user_id = ? AND case_id = ? ORDER BY seq ASC",
                (user_id, case_id),
            ).fetchall()
        return [_deserialize_audit_entry(json.loads(r["payload_json"])) for r in rows]

    def append_user_qa_message(self, user_id: str, case_id: str, message: dict[str, Any]) -> None:
        rec = copy.deepcopy(message)
        ts = str(rec.get("timestamp_ist") or rec.get("timestamp") or now_ist_iso())
        rec["timestamp"] = ts
        rec["timestamp_ist"] = ts
        with self._lock:
            self._conn.execute(
                """
                INSERT INTO user_qa_messages (user_id, case_id, msg_id, timestamp_ist, payload_json)
                VALUES (?, ?, ?, ?, ?)
                """,
                (
                    user_id,
                    case_id,
                    str(rec.get("id") or f"QA-{uuid.uuid4().hex[:8].upper()}"),
                    ts,
                    json.dumps(rec, ensure_ascii=False),
                ),
            )
            self._conn.commit()

    def get_user_qa_messages(self, user_id: str, case_id: str) -> list[dict[str, Any]]:
        with self._lock:
            rows = self._conn.execute(
                "SELECT payload_json FROM user_qa_messages WHERE user_id = ? AND case_id = ? ORDER BY seq ASC",
                (user_id, case_id),
            ).fetchall()
        return [json.loads(r["payload_json"]) for r in rows]

    def reset_user_workspace(self, user_id: str) -> dict[str, int]:
        with self._lock:
            cur = self._conn.cursor()
            c_txns = cur.execute("DELETE FROM user_transactions WHERE user_id = ?", (user_id,)).rowcount
            c_evid = cur.execute("DELETE FROM user_evidences WHERE user_id = ?", (user_id,)).rowcount
            c_cases = cur.execute("DELETE FROM user_cases WHERE user_id = ?", (user_id,)).rowcount
            c_over = cur.execute("DELETE FROM user_case_overrides WHERE user_id = ?", (user_id,)).rowcount
            c_tri = cur.execute("DELETE FROM user_triage_runs WHERE user_id = ?", (user_id,)).rowcount
            c_aud = cur.execute("DELETE FROM user_audit_logs WHERE user_id = ?", (user_id,)).rowcount
            c_qa = cur.execute("DELETE FROM user_qa_messages WHERE user_id = ?", (user_id,)).rowcount
            self._conn.commit()

        # Clean local uploaded files for this user
        safe_uid = re.sub(r"[^A-Za-z0-9_-]+", "_", user_id).strip("._-") or "user"
        resolved_root = self.uploads_dir.resolve()
        user_dir = (resolved_root / safe_uid).resolve()
        if user_dir.is_relative_to(resolved_root) and user_dir != resolved_root and user_dir.is_dir():
            shutil.rmtree(user_dir, ignore_errors=True)

        return {
            "transactions": max(0, c_txns),
            "evidences": max(0, c_evid),
            "cases": max(0, c_cases),
            "case_overrides": max(0, c_over),
            "triage_runs": max(0, c_tri),
            "audit_logs": max(0, c_aud),
            "qa_messages": max(0, c_qa),
        }

    def close(self) -> None:
        with self._lock:
            self._conn.close()


# ===========================================================================
# Cloud Firestore + Google Cloud Storage Backend (Production Cloud Run)
# ===========================================================================


class FirestoreGCSBackend(StorageBackend):
    """Cloud Firestore Native Mode + Google Cloud Storage backend for Cloud Run."""

    backend_name = "firestore"

    def __init__(
        self,
        *,
        data_dir: Path = DATA_DIR,
        evidence_dir: Path = EVIDENCE_DIR,
        prompts_dir: Path = PROMPTS_DIR,
    ) -> None:
        super().__init__(data_dir=data_dir, evidence_dir=evidence_dir, prompts_dir=prompts_dir)
        from google.cloud import firestore, storage

        self.project_id = (
            os.environ.get("FIRESTORE_PROJECT_ID", "").strip()
            or os.environ.get("GOOGLE_CLOUD_PROJECT", "").strip()
            or None
        )
        self.database_id = os.environ.get("FIRESTORE_DATABASE", "(default)").strip() or "(default)"
        self.bucket_name = os.environ.get("GCS_EVIDENCE_BUCKET", "").strip()

        self.db = firestore.Client(project=self.project_id, database=self.database_id)
        self.storage_client = storage.Client(project=self.project_id) if self.bucket_name else None
        self._fallback_uploads_dir: Optional[Path] = None
        self._seq_lock = threading.Lock()
        self._seq_counter = 0

        self._ensure_baseline_seeded()

    def _get_fallback_uploads_dir(self) -> Path:
        if self._fallback_uploads_dir is None:
            self._fallback_uploads_dir = _resolve_writable_uploads_dir()
        return self._fallback_uploads_dir

    @property
    def gcs_bucket_configured(self) -> bool:
        return bool(self.bucket_name and self.storage_client is not None)

    def _next_order_key(self) -> str:
        with self._seq_lock:
            self._seq_counter += 1
            return f"{int(time.time() * 1000):015d}_{self._seq_counter:06d}"

    def _ensure_baseline_seeded(self) -> None:
        sentinel_ref = self.db.collection("system_meta").document("seed_v2")
        snap = sentinel_ref.get()
        if snap.exists:
            data = snap.to_dict() or {}
            if data.get("version") == SEED_SENTINEL_VERSION:
                return

        logger.info(
            "Seeding baseline FinGuard v2 dataset to Firestore (%d txns, %d cases, %d evidences)...",
            len(self._baseline_txns),
            len(self._baseline_cases),
            len(self._baseline_evidences),
        )
        batch = self.db.batch()
        ops = 0

        def _commit_if_needed(force: bool = False) -> None:
            nonlocal batch, ops
            if ops > 0 and (force or ops >= MAX_FIRESTORE_BATCH_OPS):
                batch.commit()
                batch = self.db.batch()
                ops = 0

        for txn in self._baseline_txns:
            ref = self.db.collection("baseline_transactions").document(str(txn["txn_id"]))
            batch.set(ref, txn)
            ops += 1
            _commit_if_needed()

        for idx, case in enumerate(self._baseline_cases):
            doc = dict(case)
            doc["_seq_order"] = idx
            ref = self.db.collection("baseline_cases").document(str(case["case_id"]))
            batch.set(ref, doc)
            ops += 1
            _commit_if_needed()

        for idx, evid in enumerate(self._baseline_evidences):
            doc = dict(evid)
            doc["_seq_order"] = idx
            ref = self.db.collection("baseline_evidences").document(str(evid["filename"]))
            batch.set(ref, doc)
            ops += 1
            _commit_if_needed()

        batch.set(
            sentinel_ref,
            {
                "version": SEED_SENTINEL_VERSION,
                "seeded_at_ist": now_ist_iso(),
                "transactions": len(self._baseline_txns),
                "cases": len(self._baseline_cases),
                "evidences": len(self._baseline_evidences),
            },
        )
        ops += 1
        _commit_if_needed(force=True)

    def _user_doc(self, user_id: str) -> Any:
        return self.db.collection("users").document(user_id)

    def create_user(self, user_record: dict[str, Any]) -> dict[str, Any]:
        from google.cloud.firestore_v1.base_query import FieldFilter

        email_norm = str(user_record["email"]).strip().lower()
        rec = dict(user_record)
        rec["email"] = email_norm

        existing = list(
            self.db.collection("users")
            .where(filter=FieldFilter("email", "==", email_norm))
            .limit(1)
            .stream()
        )
        if existing:
            raise ValueError(f"An account with email '{email_norm}' already exists.")

        self._user_doc(rec["user_id"]).set(rec)
        return rec

    def get_user_by_email(self, email: str) -> Optional[dict[str, Any]]:
        from google.cloud.firestore_v1.base_query import FieldFilter

        email_norm = email.strip().lower()
        snaps = list(
            self.db.collection("users")
            .where(filter=FieldFilter("email", "==", email_norm))
            .limit(1)
            .stream()
        )
        if not snaps:
            return None
        return snaps[0].to_dict()

    def get_user_by_id(self, user_id: str) -> Optional[dict[str, Any]]:
        snap = self._user_doc(user_id).get()
        return snap.to_dict() if snap.exists else None

    def upsert_user_transactions(self, user_id: str, txns: list[dict[str, Any]]) -> list[dict[str, Any]]:
        saved: list[dict[str, Any]] = []
        col = self._user_doc(user_id).collection("transactions")
        batch = self.db.batch()
        ops = 0

        for item in txns:
            rec = copy.deepcopy(item)
            rec["is_custom"] = True
            rec["is_synthetic"] = True
            rec["_order_key"] = self._next_order_key()
            batch.set(col.document(str(rec["txn_id"])), rec)
            ops += 1
            if ops >= MAX_FIRESTORE_BATCH_OPS:
                batch.commit()
                batch = self.db.batch()
                ops = 0
            clean = dict(rec)
            clean.pop("_order_key", None)
            saved.append(clean)

        if ops > 0:
            batch.commit()
        return saved

    def list_user_transactions(self, user_id: str) -> list[dict[str, Any]]:
        col = self._user_doc(user_id).collection("transactions")
        items: list[dict[str, Any]] = []
        for snap in col.stream():
            d = snap.to_dict() or {}
            d.pop("_order_key", None)
            items.append(d)
        items.sort(key=_parse_timestamp_sort_key, reverse=True)
        return items

    def get_user_transaction(self, user_id: str, txn_id: str) -> Optional[dict[str, Any]]:
        snap = self._user_doc(user_id).collection("transactions").document(txn_id).get()
        if not snap.exists:
            return None
        d = snap.to_dict() or {}
        d.pop("_order_key", None)
        return d

    def save_user_evidence(
        self,
        user_id: str,
        *,
        original_name: str,
        raw_bytes: bytes,
        doc_type: str = "Receipt / Invoice",
        notes: str = "",
        prefix: str = "evid",
    ) -> dict[str, Any]:
        safe_filename = _sanitize_upload_filename(original_name, prefix=prefix)
        sha256_hex = hashlib.sha256(raw_bytes).hexdigest()
        mime_type = _infer_mime_type(safe_filename)
        evidence_id = f"EVID-{uuid.uuid4().hex[:8].upper()}"
        uploaded_at = now_ist_iso()
        gcs_blob_path = f"users/{user_id}/evidence/{safe_filename}"

        if self.gcs_bucket_configured and self.storage_client is not None:
            bucket = self.storage_client.bucket(self.bucket_name)
            blob = bucket.blob(gcs_blob_path)
            blob.upload_from_string(raw_bytes, content_type=mime_type)
        else:
            safe_uid = re.sub(r"[^A-Za-z0-9_-]+", "_", user_id).strip("._-") or "user"
            fallback_root = self._get_fallback_uploads_dir().resolve()
            user_dir = (fallback_root / safe_uid).resolve()
            if not user_dir.is_relative_to(fallback_root):
                raise ValueError("Invalid fallback user upload directory.")
            user_dir.mkdir(parents=True, exist_ok=True)
            (user_dir / safe_filename).write_bytes(raw_bytes)

        meta: dict[str, Any] = {
            "evidence_id": evidence_id,
            "filename": safe_filename,
            "original_name": Path(original_name).name,
            "mime_type": mime_type,
            "size_bytes": len(raw_bytes),
            "sha256": sha256_hex,
            "doc_type": doc_type.strip() or "Receipt / Invoice",
            "notes": notes.strip(),
            "uploaded_at_ist": uploaded_at,
            "url": f"/evidence/{safe_filename}",
            "gcs_blob_path": gcs_blob_path if self.gcs_bucket_configured else None,
            "is_custom": True,
            "_order_key": self._next_order_key(),
        }
        self._user_doc(user_id).collection("evidences").document(safe_filename).set(meta)
        public_meta = dict(meta)
        public_meta.pop("_order_key", None)
        public_meta.pop("gcs_blob_path", None)
        return public_meta

    def list_user_evidences(self, user_id: str) -> list[dict[str, Any]]:
        col = self._user_doc(user_id).collection("evidences")
        raw_items = [snap.to_dict() or {} for snap in col.stream()]
        raw_items.sort(key=lambda d: str(d.get("_order_key") or d.get("uploaded_at_ist") or ""), reverse=True)
        out: list[dict[str, Any]] = []
        for item in raw_items:
            clean = dict(item)
            clean.pop("_order_key", None)
            clean.pop("gcs_blob_path", None)
            out.append(clean)
        return out

    def get_user_evidence_meta(self, user_id: str, filename: str) -> Optional[dict[str, Any]]:
        if not _is_safe_single_filename(filename):
            return None
        snap = self._user_doc(user_id).collection("evidences").document(filename).get()
        if not snap.exists:
            return None
        d = snap.to_dict() or {}
        d.pop("_order_key", None)
        d.pop("gcs_blob_path", None)
        return d

    def read_user_evidence_bytes(self, user_id: str, filename: str) -> Optional[tuple[bytes, str]]:
        if not _is_safe_single_filename(filename):
            return None
        snap = self._user_doc(user_id).collection("evidences").document(filename).get()
        if not snap.exists:
            return None
        meta = snap.to_dict() or {}
        mime_type = str(meta.get("mime_type") or _infer_mime_type(filename))
        blob_path = meta.get("gcs_blob_path")

        if blob_path and self.gcs_bucket_configured and self.storage_client is not None:
            bucket = self.storage_client.bucket(self.bucket_name)
            blob = bucket.blob(str(blob_path))
            if not blob.exists():
                return None
            return (blob.download_as_bytes(), mime_type)

        safe_uid = re.sub(r"[^A-Za-z0-9_-]+", "_", user_id).strip("._-") or "user"
        fallback_root = self._get_fallback_uploads_dir().resolve()
        candidate = (fallback_root / safe_uid / filename).resolve()
        if candidate.is_relative_to(fallback_root) and candidate.is_file():
            return (candidate.read_bytes(), mime_type)
        return None

    def save_user_case(self, user_id: str, case_record: dict[str, Any]) -> dict[str, Any]:
        rec = copy.deepcopy(case_record)
        rec["is_custom"] = True
        rec["is_synthetic"] = True
        doc = dict(rec)
        doc["_order_key"] = self._next_order_key()
        self._user_doc(user_id).collection("cases").document(str(rec["case_id"])).set(doc)
        return rec

    def list_user_cases(self, user_id: str) -> list[dict[str, Any]]:
        col = self._user_doc(user_id).collection("cases")
        raw_items = [snap.to_dict() or {} for snap in col.stream()]
        raw_items.sort(key=lambda d: str(d.get("_order_key") or d.get("timestamp_ist") or ""), reverse=True)
        out: list[dict[str, Any]] = []
        for item in raw_items:
            clean = dict(item)
            clean.pop("_order_key", None)
            out.append(clean)
        return out

    def get_user_case(self, user_id: str, case_id: str) -> Optional[dict[str, Any]]:
        snap = self._user_doc(user_id).collection("cases").document(case_id).get()
        if not snap.exists:
            return None
        d = snap.to_dict() or {}
        d.pop("_order_key", None)
        return d

    def get_user_case_overrides(self, user_id: str) -> dict[str, list[str]]:
        col = self._user_doc(user_id).collection("case_overrides")
        out: dict[str, list[str]] = {}
        for snap in col.stream():
            d = snap.to_dict() or {}
            out[snap.id] = list(d.get("extra_evidence_files") or [])
        return out

    def add_case_evidence_override(
        self, user_id: str, case_id: str, filenames: list[str]
    ) -> list[str]:
        ref = self._user_doc(user_id).collection("case_overrides").document(case_id)
        snap = ref.get()
        existing: list[str] = list((snap.to_dict() or {}).get("extra_evidence_files") or []) if snap.exists else []
        for fname in filenames:
            if fname not in existing:
                existing.append(fname)
        ref.set({"case_id": case_id, "extra_evidence_files": existing, "updated_at_ist": now_ist_iso()})
        return existing

    def save_user_triage(self, user_id: str, case_id: str, result: Any) -> None:
        data = _serialize_triage_response(result)
        self._user_doc(user_id).collection("triage_runs").document(case_id).set(
            {
                "case_id": case_id,
                "updated_at_ist": now_ist_iso(),
                "payload": data,
            }
        )

    def get_user_triage(self, user_id: str, case_id: str) -> Optional[TriageResponse]:
        snap = self._user_doc(user_id).collection("triage_runs").document(case_id).get()
        if not snap.exists:
            return None
        doc = snap.to_dict() or {}
        return _deserialize_triage_response(doc.get("payload"))

    def get_all_user_triage_Map(self, user_id: str) -> dict[str, TriageResponse]:
        col = self._user_doc(user_id).collection("triage_runs")
        out: dict[str, TriageResponse] = {}
        for snap in col.stream():
            doc = snap.to_dict() or {}
            parsed = _deserialize_triage_response(doc.get("payload"))
            if parsed is not None:
                out[snap.id] = parsed
        return out

    def append_user_audit_entry(self, user_id: str, case_id: str, entry: Any) -> None:
        data = _serialize_audit_entry(entry)
        order_key = self._next_order_key()
        entry_id = str(data.get("entry_id") or f"AUD-{uuid.uuid4().hex[:8].upper()}")
        doc_id = f"{order_key}_{entry_id}"
        self._user_doc(user_id).collection("audit_logs").document(doc_id).set(
            {
                "case_id": case_id,
                "order_key": order_key,
                "payload": data,
            }
        )

    def get_user_audit_log(self, user_id: str, case_id: str) -> list[AuditEntry]:
        from google.cloud.firestore_v1.base_query import FieldFilter

        snaps = list(
            self._user_doc(user_id)
            .collection("audit_logs")
            .where(filter=FieldFilter("case_id", "==", case_id))
            .stream()
        )
        rows = [s.to_dict() or {} for s in snaps]
        rows.sort(key=lambda r: str(r.get("order_key") or ""))
        return [_deserialize_audit_entry(r["payload"]) for r in rows if r.get("payload")]

    def append_user_qa_message(self, user_id: str, case_id: str, message: dict[str, Any]) -> None:
        rec = copy.deepcopy(message)
        ts = str(rec.get("timestamp_ist") or rec.get("timestamp") or now_ist_iso())
        rec["timestamp"] = ts
        rec["timestamp_ist"] = ts
        order_key = self._next_order_key()
        msg_id = str(rec.get("id") or f"QA-{uuid.uuid4().hex[:8].upper()}")
        doc_id = f"{order_key}_{msg_id}"
        self._user_doc(user_id).collection("qa_messages").document(doc_id).set(
            {
                "case_id": case_id,
                "order_key": order_key,
                "payload": rec,
            }
        )

    def get_user_qa_messages(self, user_id: str, case_id: str) -> list[dict[str, Any]]:
        from google.cloud.firestore_v1.base_query import FieldFilter

        snaps = list(
            self._user_doc(user_id)
            .collection("qa_messages")
            .where(filter=FieldFilter("case_id", "==", case_id))
            .stream()
        )
        rows = [s.to_dict() or {} for s in snaps]
        rows.sort(key=lambda r: str(r.get("order_key") or ""))
        return [dict(r["payload"]) for r in rows if r.get("payload")]

    def reset_user_workspace(self, user_id: str) -> dict[str, int]:
        subcols = (
            "transactions",
            "evidences",
            "cases",
            "case_overrides",
            "triage_runs",
            "audit_logs",
            "qa_messages",
        )
        deleted_counts: dict[str, int] = {}
        user_ref = self._user_doc(user_id)

        for name in subcols:
            snaps = list(user_ref.collection(name).stream())
            deleted_counts[name] = len(snaps)
            batch = self.db.batch()
            ops = 0
            for snap in snaps:
                batch.delete(snap.reference)
                ops += 1
                if ops >= MAX_FIRESTORE_BATCH_OPS:
                    batch.commit()
                    batch = self.db.batch()
                    ops = 0
            if ops > 0:
                batch.commit()

        if self.gcs_bucket_configured and self.storage_client is not None:
            bucket = self.storage_client.bucket(self.bucket_name)
            for blob in bucket.list_blobs(prefix=f"users/{user_id}/evidence/"):
                blob.delete()

        if self._fallback_uploads_dir is not None:
            safe_uid = re.sub(r"[^A-Za-z0-9_-]+", "_", user_id).strip("._-") or "user"
            fallback_root = self._fallback_uploads_dir.resolve()
            local_dir = (fallback_root / safe_uid).resolve()
            if local_dir.is_relative_to(fallback_root) and local_dir != fallback_root and local_dir.is_dir():
                shutil.rmtree(local_dir, ignore_errors=True)

        return deleted_counts


# ===========================================================================
# UserScopedStore Adapter (Drop-in compatible with gemini_service.py)
# ===========================================================================


class UserScopedStore:
    """Per-user isolated view over StorageBackend, compatible with gemini_service.py."""

    def __init__(
        self,
        backend: StorageBackend,
        user_id: str,
        *,
        scope: str = "all",
    ) -> None:
        self.backend = backend
        self.user_id = user_id
        self.scope = scope if scope in {"all", "custom", "baseline"} else "all"

    # --- Prompt & Policy Helpers ---

    def load_prompt(self, filename: str) -> str:
        return self.backend.load_prompt(filename)

    def load_prompt_json(self, filename: str) -> Any:
        return self.backend.load_prompt_json(filename)

    def get_policy_rules(self) -> str:
        return self.backend.get_policy_rules()

    # --- Evidence Helpers ---

    def get_evidence_urls(self, evidence_files: list[str]) -> list[str]:
        return [f"/evidence/{fname}" for fname in evidence_files if _is_safe_single_filename(fname)]

    def evidence_exists(self, filename: str) -> bool:
        if not _is_safe_single_filename(filename):
            return False
        if self.backend.is_baseline_evidence(filename):
            return True
        return self.backend.get_user_evidence_meta(self.user_id, filename) is not None

    def read_evidence_bytes(self, filename: str) -> Optional[tuple[bytes, str]]:
        """Read (bytes, mime_type) from static baseline evidence or user's isolated evidence vault."""
        if not _is_safe_single_filename(filename):
            return None
        static_res = self.backend.read_static_evidence_bytes(filename)
        if static_res is not None:
            return static_res
        return self.backend.read_user_evidence_bytes(self.user_id, filename)

    def resolve_evidence_path(self, filename: str) -> Optional[Path]:
        """Fallback path resolver for static evidence files."""
        return self.backend.resolve_static_evidence_path(filename)

    def list_evidences(self, scope: Optional[str] = None) -> list[dict[str, Any]]:
        eff_scope = scope or self.scope
        if eff_scope == "custom":
            return self.backend.list_user_evidences(self.user_id)
        if eff_scope == "baseline":
            return self.backend.list_baseline_evidences()
        return [*self.backend.list_user_evidences(self.user_id), *self.backend.list_baseline_evidences()]

    # --- Transaction Helpers ---

    def list_transactions(self, scope: Optional[str] = None) -> list[dict[str, Any]]:
        eff_scope = scope or self.scope
        if eff_scope == "custom":
            return self.backend.list_user_transactions(self.user_id)
        if eff_scope == "baseline":
            txns = self.backend.list_baseline_transactions()
            txns.sort(key=_parse_timestamp_sort_key, reverse=True)
            return txns

        user_txns = self.backend.list_user_transactions(self.user_id)
        seen_ids = {str(t["txn_id"]) for t in user_txns if t.get("txn_id")}
        merged = list(user_txns)
        for bt in self.backend.list_baseline_transactions():
            if str(bt.get("txn_id")) not in seen_ids:
                merged.append(bt)
        merged.sort(key=_parse_timestamp_sort_key, reverse=True)
        return merged

    def get_transaction(self, txn_id: str) -> Optional[dict[str, Any]]:
        if not txn_id:
            return None
        user_txn = self.backend.get_user_transaction(self.user_id, txn_id)
        if user_txn is not None:
            return user_txn
        base_txn = self.backend._baseline_txns_by_id.get(txn_id)
        return copy.deepcopy(base_txn) if base_txn is not None else None

    def get_transactions_by_ids(self, txn_ids: list[str]) -> list[dict[str, Any]]:
        found: list[dict[str, Any]] = []
        for tid in txn_ids:
            txn = self.get_transaction(tid)
            if txn is not None:
                found.append(txn)
        return found

    def get_recent_account_transactions(self, account_id: str, limit: int = 10) -> list[dict[str, Any]]:
        if not account_id or limit <= 0:
            return []
        acc_norm = account_id.strip()
        user_acc_txns = [
            t
            for t in self.backend.list_user_transactions(self.user_id)
            if str(t.get("account_id") or "") == acc_norm
        ]
        seen = {str(t.get("txn_id")) for t in user_acc_txns if t.get("txn_id")}
        base_acc_txns = [
            copy.deepcopy(t)
            for t in self.backend._baseline_txns_by_account.get(acc_norm, [])
            if str(t.get("txn_id")) not in seen
        ]
        combined = [*user_acc_txns, *base_acc_txns]
        combined.sort(key=_parse_timestamp_sort_key, reverse=True)
        return combined[:limit]

    # --- Case Helpers ---

    def _apply_case_override(
        self, case: dict[str, Any], overrides: Optional[dict[str, list[str]]] = None
    ) -> dict[str, Any]:
        merged = copy.deepcopy(case)
        cid = str(merged.get("case_id") or "")
        extra_map = overrides if overrides is not None else self.backend.get_user_case_overrides(self.user_id)
        extra_files = extra_map.get(cid, [])
        if extra_files:
            ev_list = list(merged.get("evidence_files") or [])
            for f in extra_files:
                if f not in ev_list:
                    ev_list.append(f)
            merged["evidence_files"] = ev_list
        return merged

    def list_cases(self, scope: Optional[str] = None) -> list[dict[str, Any]]:
        eff_scope = scope or self.scope
        overrides = self.backend.get_user_case_overrides(self.user_id)

        if eff_scope == "custom":
            return [strip_ground_truth(c) for c in self.backend.list_user_cases(self.user_id)]
        if eff_scope == "baseline":
            return [
                strip_ground_truth(self._apply_case_override(c, overrides))
                for c in self.backend.list_baseline_cases()
            ]

        custom_cases = [strip_ground_truth(c) for c in self.backend.list_user_cases(self.user_id)]
        baseline_cases = [
            strip_ground_truth(self._apply_case_override(c, overrides))
            for c in self.backend.list_baseline_cases()
        ]
        return [*custom_cases, *baseline_cases]

    def get_case(self, case_id: str) -> Optional[dict[str, Any]]:
        user_case = self.backend.get_user_case(self.user_id, case_id)
        if user_case is not None:
            return strip_ground_truth(user_case)
        base_case = self.backend._baseline_cases_by_id.get(case_id)
        if base_case is None:
            return None
        return strip_ground_truth(self._apply_case_override(base_case))

    def get_prompt_safe_case(self, case_id: str) -> Optional[dict[str, Any]]:
        return self.get_case(case_id)

    def attach_evidences_to_case(self, case_id: str, filenames: list[str]) -> dict[str, Any]:
        clean_names: list[str] = []
        for fname in filenames:
            name = fname.strip()
            if not name:
                continue
            if not self.evidence_exists(name):
                raise ValueError(f"Evidence file '{name}' not found in Evidence Vault.")
            if name not in clean_names:
                clean_names.append(name)

        if not clean_names:
            raise ValueError("At least one valid evidence filename is required.")

        user_case = self.backend.get_user_case(self.user_id, case_id)
        if user_case is not None:
            ev_list = list(user_case.get("evidence_files") or [])
            for f in clean_names:
                if f not in ev_list:
                    ev_list.append(f)
            user_case["evidence_files"] = ev_list
            saved = self.backend.save_user_case(self.user_id, user_case)
            return strip_ground_truth(saved)

        base_case = self.backend._baseline_cases_by_id.get(case_id)
        if base_case is None:
            raise KeyError(f"Case '{case_id}' not found.")

        self.backend.add_case_evidence_override(self.user_id, case_id, clean_names)
        return strip_ground_truth(self._apply_case_override(base_case))

    # --- Triage, Audit & Q&A Helpers ---

    def save_triage_result(self, case_id: str, result: Any) -> None:
        self.backend.save_user_triage(self.user_id, case_id, result)

    def get_triage_result(self, case_id: str) -> Optional[TriageResponse]:
        return self.backend.get_user_triage(self.user_id, case_id)

    def get_all_triage_results(self) -> dict[str, TriageResponse]:
        return self.backend.get_all_user_triage_Map(self.user_id)

    def append_audit_entry(self, case_id: str, entry: Any) -> None:
        self.backend.append_user_audit_entry(self.user_id, case_id, entry)

    def get_audit_log(self, case_id: str) -> list[AuditEntry]:
        return self.backend.get_user_audit_log(self.user_id, case_id)

    def append_qa_message(self, case_id: str, message: dict[str, Any]) -> None:
        self.backend.append_user_qa_message(self.user_id, case_id, message)

    def get_qa_messages(self, case_id: str) -> list[dict[str, Any]]:
        return self.backend.get_user_qa_messages(self.user_id, case_id)

    def get_workspace_stats(self) -> dict[str, int]:
        return {
            "baseline_cases": self.backend.baseline_cases_count,
            "custom_cases": len(self.backend.list_user_cases(self.user_id)),
            "baseline_transactions": self.backend.baseline_transactions_count,
            "custom_transactions": len(self.backend.list_user_transactions(self.user_id)),
            "baseline_evidences": self.backend.baseline_evidences_count,
            "custom_evidences": len(self.backend.list_user_evidences(self.user_id)),
        }


# ===========================================================================
# Singleton Backend Resolution & Test Reconfiguration
# ===========================================================================

_backend_lock = threading.Lock()
_active_backend: Optional[StorageBackend] = None


def resolve_storage_mode() -> str:
    """Resolve effective storage backend ('firestore' or 'sqlite') from environment."""
    raw = os.environ.get("STORAGE_BACKEND", "auto").strip().lower()
    if raw == "firestore":
        return "firestore"
    if raw == "sqlite":
        return "sqlite"
    # "auto" -> use Firestore only when running on Cloud Run (K_SERVICE) or explicitly opted in
    if os.environ.get("K_SERVICE", "").strip() or os.environ.get("FIRESTORE_ENABLED", "").strip().lower() in {
        "1",
        "true",
        "yes",
        "on",
    }:
        return "firestore"
    return "sqlite"


def get_storage_backend() -> StorageBackend:
    """Return the active singleton StorageBackend instance."""
    global _active_backend
    if _active_backend is not None:
        return _active_backend
    with _backend_lock:
        if _active_backend is None:
            mode = resolve_storage_mode()
            if mode == "firestore":
                _active_backend = FirestoreGCSBackend()
            else:
                _active_backend = SQLiteLocalBackend()
        return _active_backend


def configure_sqlite_backend_for_tests(*, db_path: Path, uploads_dir: Path) -> SQLiteLocalBackend:
    """Reconfigure the active StorageBackend to an isolated temporary SQLite DB and uploads folder."""
    global _active_backend
    with _backend_lock:
        backend = SQLiteLocalBackend(db_path=db_path, uploads_dir=uploads_dir)
        _active_backend = backend
        return backend
