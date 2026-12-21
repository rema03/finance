from __future__ import annotations

import base64
import hashlib
import hmac
import json
import secrets
import sqlite3
import time
from datetime import datetime, timedelta, timezone

from fastapi import Request

from app.config import Settings
from app.db import connect_db, get_or_create_db_session_secret, transaction
from app.errors import AppError, AuthError, DomainValidationError
from app.seed import utc_now_iso

SESSION_COOKIE_NAME = "jimin_finance_session"
SESSION_TTL_SECONDS = 30 * 24 * 60 * 60  # 30 days
MAX_FAILED_ATTEMPTS = 10
LOCKOUT_SECONDS = 60


def _b64url_encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def _b64url_decode(encoded: str) -> bytes:
    padding = "=" * (-len(encoded) % 4)
    return base64.urlsafe_b64decode((encoded + padding).encode("ascii"))


def hash_password(password: str, salt_hex: str | None = None) -> str:
    salt_hex = salt_hex or secrets.token_hex(16)
    derived = hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt_hex.encode("utf-8"),
        n=16384,
        r=8,
        p=1,
        dklen=64,
    ).hex()
    return f"scrypt:{salt_hex}:{derived}"


def verify_password(password: str, stored_hash: str) -> bool:
    parts = stored_hash.split(":")
    if len(parts) != 3 or parts[0] != "scrypt":
        return False
    _, salt_hex, expected_hex = parts
    try:
        actual = hashlib.scrypt(
            password.encode("utf-8"),
            salt=salt_hex.encode("utf-8"),
            n=16384,
            r=8,
            p=1,
            dklen=64,
        )
        expected = bytes.fromhex(expected_hex)
    except ValueError:
        return False
    return hmac.compare_digest(actual, expected)


def create_session_token(
    secret: str, ttl_seconds: int = SESSION_TTL_SECONDS, now_ts: int | None = None
) -> tuple[str, str]:
    iat = int(time.time()) if now_ts is None else now_ts
    exp = iat + ttl_seconds
    payload_bytes = json.dumps({"sub": "owner", "iat": iat, "exp": exp, "v": 1}, separators=(",", ":")).encode("utf-8")
    payload_b64 = _b64url_encode(payload_bytes)
    sig = hmac.new(secret.encode("utf-8"), payload_b64.encode("ascii"), hashlib.sha256).digest()
    sig_b64 = _b64url_encode(sig)
    expires_at = datetime.fromtimestamp(exp, tz=timezone.utc).isoformat().replace("+00:00", "Z")
    return f"{payload_b64}.{sig_b64}", expires_at


def verify_session_token(token: str | None, secret: str, now_ts: int | None = None) -> bool:
    if not token or not isinstance(token, str):
        return False
    parts = token.split(".")
    if len(parts) != 2:
        return False
    payload_b64, sig_b64 = parts
    if not payload_b64 or not sig_b64:
        return False

    expected_sig = _b64url_encode(
        hmac.new(secret.encode("utf-8"), payload_b64.encode("ascii"), hashlib.sha256).digest()
    )
    if not hmac.compare_digest(sig_b64, expected_sig):
        return False

    try:
        payload = json.loads(_b64url_decode(payload_b64).decode("utf-8"))
        exp = payload.get("exp")
        if payload.get("sub") != "owner" or not isinstance(exp, int):
            return False
        current = int(time.time()) if now_ts is None else now_ts
        return exp > current
    except Exception:
        return False


def should_use_secure_cookie(request: Request) -> bool:
    forwarded = request.headers.get("x-forwarded-proto")
    if forwarded:
        return forwarded.split(",")[0].strip().lower() == "https"
    return request.url.scheme == "https"


def get_client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        first = forwarded.split(",")[0].strip()
        if first:
            return first
    real_ip = request.headers.get("x-real-ip")
    if real_ip and real_ip.strip():
        return real_ip.strip()
    if request.client and request.client.host:
        return request.client.host
    return "local"


def extract_token_from_request(request: Request) -> str | None:
    auth_header = request.headers.get("authorization", "")
    if auth_header.lower().startswith("bearer "):
        token = auth_header[7:].strip()
        if token:
            return token
    cookie_token = request.cookies.get(SESSION_COOKIE_NAME)
    if cookie_token:
        return cookie_token.strip()
    return None


class RateLimiter:
    def __init__(self, max_attempts: int = MAX_FAILED_ATTEMPTS, lockout_seconds: int = LOCKOUT_SECONDS) -> None:
        self.max_attempts = max_attempts
        self.lockout_seconds = lockout_seconds
        self._state: dict[str, tuple[int, float]] = {}

    def check_locked(self, client_key: str) -> None:
        now = time.monotonic()
        entry = self._state.get(client_key)
        if entry and entry[1] > now:
            remaining = max(1, int(entry[1] - now + 0.999))
            raise AppError(
                f"비밀번호 입력 시도가 너무 많습니다. {remaining}초 뒤에 다시 시도해 주세요.",
                status_code=429,
                code="RATE_LIMITED",
            )

    def record_failure(self, client_key: str) -> None:
        now = time.monotonic()
        prev_count, prev_lock = self._state.get(client_key, (0, 0.0))
        if prev_lock <= now and prev_lock > 0:
            prev_count = 0
        next_count = prev_count + 1
        if next_count >= self.max_attempts:
            self._state[client_key] = (0, now + self.lockout_seconds)
            raise AppError(
                f"비밀번호를 여러 번 잘못 입력했습니다. {self.lockout_seconds}초 뒤에 다시 시도해 주세요.",
                status_code=429,
                code="RATE_LIMITED",
            )
        self._state[client_key] = (next_count, 0.0)

    def reset(self, client_key: str) -> None:
        self._state.pop(client_key, None)


class AuthService:
    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self.rate_limiter = RateLimiter()

    def _connect(self) -> sqlite3.Connection:
        return connect_db(self.settings.db_path)

    def get_mode(self) -> str:
        if self.settings.app_password:
            return "env"
        conn = self._connect()
        try:
            row = conn.execute("SELECT password_hash FROM auth_config WHERE id = 1").fetchone()
            return "file" if row else "setup_required"
        finally:
            conn.close()

    def get_session_secret(self) -> str:
        if self.settings.auth_secret and len(self.settings.auth_secret) >= 16:
            return self.settings.auth_secret
        conn = self._connect()
        try:
            return get_or_create_db_session_secret(conn)
        finally:
            conn.close()

    def is_authenticated(self, request: Request) -> bool:
        if self.get_mode() == "setup_required":
            return False
        token = extract_token_from_request(request)
        if not token:
            return False
        return verify_session_token(token, self.get_session_secret())

    def setup_password(self, password: str) -> tuple[str, str]:
        if self.get_mode() != "setup_required":
            raise DomainValidationError("이미 잠금 비밀번호가 설정되어 있습니다.")
        trimmed = password.strip()
        if len(trimmed) < 4 or len(trimmed) > 100:
            raise DomainValidationError("비밀번호는 4자 이상 100자 이하로 입력해 주세요.")

        conn = self._connect()
        try:
            secret = self.settings.auth_secret if (self.settings.auth_secret and len(self.settings.auth_secret) >= 16) else get_or_create_db_session_secret(conn)
            with transaction(conn):
                conn.execute(
                    """
                    INSERT INTO auth_config (id, password_hash, session_secret, updated_at)
                    VALUES (1, ?, ?, ?)
                    """,
                    (hash_password(trimmed), secret, utc_now_iso()),
                )
        finally:
            conn.close()

        return create_session_token(secret)

    def login(self, password: str, client_ip: str) -> tuple[str, str]:
        self.rate_limiter.check_locked(client_ip)
        mode = self.get_mode()
        if mode == "setup_required":
            raise AuthError("초기 잠금 비밀번호 설정이 필요합니다.", status_code=401, code="SETUP_REQUIRED")

        matched = False
        if mode == "env" and self.settings.app_password is not None:
            matched = hmac.compare_digest(
                hashlib.sha256(password.encode("utf-8")).digest(),
                hashlib.sha256(self.settings.app_password.encode("utf-8")).digest(),
            )
        else:
            conn = self._connect()
            try:
                row = conn.execute("SELECT password_hash FROM auth_config WHERE id = 1").fetchone()
                if row:
                    matched = verify_password(password, str(row["password_hash"]))
            finally:
                conn.close()

        if not matched:
            self.rate_limiter.record_failure(client_ip)
            raise AuthError("비밀번호가 올바르지 않습니다.", status_code=401, code="UNAUTHORIZED")

        self.rate_limiter.reset(client_ip)
        return create_session_token(self.get_session_secret())

    def change_password(self, current_password: str, new_password: str) -> None:
        mode = self.get_mode()
        if mode == "env":
            raise DomainValidationError(
                "서버 환경변수(APP_PASSWORD)로 비밀번호가 고정되어 있어 환경변수를 수정해야 변경할 수 있습니다."
            )
        if mode == "setup_required":
            raise DomainValidationError("먼저 초기 잠금 비밀번호를 설정해 주세요.")

        conn = self._connect()
        try:
            row = conn.execute("SELECT password_hash FROM auth_config WHERE id = 1").fetchone()
            if not row or not verify_password(current_password, str(row["password_hash"])):
                raise DomainValidationError("현재 비밀번호가 일치하지 않습니다.")

            trimmed_new = new_password.strip()
            if len(trimmed_new) < 4 or len(trimmed_new) > 100:
                raise DomainValidationError("새 비밀번호는 4자 이상 100자 이하로 입력해 주세요.")

            with transaction(conn):
                conn.execute(
                    "UPDATE auth_config SET password_hash = ?, updated_at = ? WHERE id = 1",
                    (hash_password(trimmed_new), utc_now_iso()),
                )
        finally:
            conn.close()


def require_auth(request: Request) -> None:
    auth_service: AuthService = request.app.state.auth_service
    mode = auth_service.get_mode()
    if mode == "setup_required":
        raise AuthError(
            "초기 잠금 비밀번호 설정이 필요합니다.",
            status_code=401,
            code="SETUP_REQUIRED",
        )
    if not auth_service.is_authenticated(request):
        raise AuthError(
            "인증이 필요합니다. 다시 로그인해 주세요.",
            status_code=401,
            code="UNAUTHORIZED",
        )
