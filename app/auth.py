"""Password hashing, HS256 JWT sessions, and FastAPI auth dependencies for FinGuard AI v2.0."""

from __future__ import annotations

import hashlib
import hmac
import logging
import os
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

import jwt
from fastapi import Cookie, Depends, HTTPException, Query, Request, Response, status

from .schemas import UserProfile
from .storage import StorageBackend, get_storage_backend

logger = logging.getLogger("finguard.auth")

PBKDF2_ITERATIONS = 310_000
JWT_ALGORITHM = "HS256"
JWT_EXPIRY_DAYS = 7
SESSION_COOKIE_NAME = "fg_session"

_LOCAL_DEV_FALLBACK_KEY = "finguard-v2-local-dev-only-non-secret-jwt-key-2026"
_warned_dev_jwt_key = False


def _get_jwt_signing_key() -> str:
    """Return FINGUARD_JWT_SECRET from env, or log a warning and use a local-only dev fallback."""
    global _warned_dev_jwt_key
    secret = os.environ.get("FINGUARD_JWT_SECRET", "").strip()
    if secret:
        return secret
    if not _warned_dev_jwt_key:
        logger.warning(
            "FINGUARD_JWT_SECRET is not set; using local development fallback key. "
            "Configure FINGUARD_JWT_SECRET via Secret Manager in Cloud Run production."
        )
        _warned_dev_jwt_key = True
    return _LOCAL_DEV_FALLBACK_KEY


def hash_password(password: str) -> str:
    """Hash a plaintext password using PBKDF2-HMAC-SHA256 with 310,000 iterations and a 16-byte salt."""
    salt = secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, PBKDF2_ITERATIONS)
    return f"pbkdf2_sha256${PBKDF2_ITERATIONS}${salt.hex()}${digest.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    """Verify a plaintext password against a stored PBKDF2-HMAC-SHA256 hash using constant-time comparison."""
    try:
        scheme, iter_str, salt_hex, digest_hex = stored_hash.split("$", 3)
        if scheme != "pbkdf2_sha256":
            return False
        iterations = int(iter_str)
        salt = bytes.fromhex(salt_hex)
        expected = bytes.fromhex(digest_hex)
    except (ValueError, TypeError):
        return False

    computed = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, iterations)
    return hmac.compare_digest(computed, expected)


def create_access_token(*, user_id: str, email: str, is_demo: bool = False) -> str:
    """Mint a 7-day HS256 JWT session token."""
    now_utc = datetime.now(timezone.utc)
    payload: dict[str, Any] = {
        "sub": user_id,
        "email": email,
        "is_demo": bool(is_demo),
        "iat": int(now_utc.timestamp()),
        "exp": int((now_utc + timedelta(days=JWT_EXPIRY_DAYS)).timestamp()),
    }
    return jwt.encode(payload, _get_jwt_signing_key(), algorithm=JWT_ALGORITHM)


def decode_access_token(token: str) -> Optional[dict[str, Any]]:
    """Decode and validate an HS256 JWT token, returning None if expired or invalid."""
    if not token:
        return None
    try:
        decoded = jwt.decode(token, _get_jwt_signing_key(), algorithms=[JWT_ALGORITHM])
        return decoded if isinstance(decoded, dict) else None
    except jwt.PyJWTError:
        return None


def set_session_cookie(response: Response, token: str, request: Optional[Request] = None) -> None:
    """Set the HTTP-only fg_session cookie so browser asset/evidence loads work seamlessly."""
    is_https = False
    if request is not None:
        proto = request.headers.get("x-forwarded-proto", request.url.scheme)
        is_https = proto.lower() == "https"
    response.set_cookie(
        key=SESSION_COOKIE_NAME,
        value=token,
        max_age=JWT_EXPIRY_DAYS * 86400,
        httponly=True,
        samesite="lax",
        secure=is_https,
        path="/",
    )


def clear_session_cookie(response: Response) -> None:
    """Clear the fg_session cookie on logout."""
    response.delete_cookie(key=SESSION_COOKIE_NAME, path="/")


def to_public_user_profile(user_record: dict[str, Any]) -> UserProfile:
    """Strip password_hash and convert a DB user record into UserProfile."""
    return UserProfile(
        user_id=str(user_record["user_id"]),
        email=str(user_record["email"]),
        display_name=str(user_record["display_name"]),
        organization=str(user_record.get("organization") or ""),
        is_demo=bool(user_record.get("is_demo", False)),
        privacy_consent_accepted=bool(user_record.get("privacy_consent_accepted", False)),
        privacy_policy_version=str(user_record.get("privacy_policy_version") or ""),
        privacy_consented_at_ist=str(user_record.get("privacy_consented_at_ist") or ""),
        created_at_ist=str(user_record.get("created_at_ist") or ""),
    )


def extract_raw_token(
    request: Request,
    fg_session: Optional[str] = None,
    query_token: Optional[str] = None,
) -> Optional[str]:
    """Extract JWT from Authorization Bearer header, fg_session cookie, or ?token= query param."""
    auth_header = request.headers.get("Authorization", "").strip()
    if auth_header.lower().startswith("bearer "):
        bearer_tok = auth_header[7:].strip()
        if bearer_tok:
            return bearer_tok

    cookie_tok = fg_session or request.cookies.get(SESSION_COOKIE_NAME)
    if cookie_tok and cookie_tok.strip():
        return cookie_tok.strip()

    q_tok = query_token or request.query_params.get("token")
    if q_tok and q_tok.strip():
        return q_tok.strip()

    return None


def get_optional_user(
    request: Request,
    fg_session: Optional[str] = Cookie(default=None),
    token: Optional[str] = Query(default=None, include_in_schema=False),
    backend: StorageBackend = Depends(get_storage_backend),
) -> Optional[dict[str, Any]]:
    """Return the authenticated DB user dict if a valid JWT is present, else None."""
    raw_token = extract_raw_token(request, fg_session=fg_session, query_token=token)
    if not raw_token:
        return None
    claims = decode_access_token(raw_token)
    if not claims:
        return None
    user_id = str(claims.get("sub") or "").strip()
    if not user_id:
        return None
    user = backend.get_user_by_id(user_id)
    if user is None or not user.get("privacy_consent_accepted"):
        return None
    return user


def get_current_user(
    user: Optional[dict[str, Any]] = Depends(get_optional_user),
) -> dict[str, Any]:
    """Require an authenticated user with accepted Privacy Policy consent, else raise HTTP 401."""
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required. Sign in or launch an Isolated Demo Workspace.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return user
