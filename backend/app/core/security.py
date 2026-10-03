"""Password hashing and JWT helpers."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any

from jose import JWTError, jwt
from passlib.context import CryptContext

from app.core.config import settings

# bcrypt is intentionally the only scheme for the MVP.
pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")


# --------------------------------------------------------------------- password
def hash_password(plain_password: str) -> str:
    """Return a bcrypt hash for the given plain-text password."""
    return pwd_context.hash(plain_password)


def verify_password(plain_password: str, password_hash: str) -> bool:
    """Constant-time comparison of a plain-text password against its hash."""
    if not plain_password or not password_hash:
        return False
    try:
        return pwd_context.verify(plain_password, password_hash)
    except Exception:
        return False


# ------------------------------------------------------------------------ jwt
ALGORITHM = settings.JWT_ALGORITHM


def create_access_token(
    subject: str,
    role: str | None = None,
    expires_delta: timedelta | None = None,
    extra_claims: dict[str, Any] | None = None,
) -> str:
    """Create a signed JWT access token.

    Args:
        subject: the user id (as string).
        role: optional role claim so the frontend can route without an extra call.
        expires_delta: custom lifetime, defaults to `ACCESS_TOKEN_EXPIRE_MINUTES`.
        extra_claims: additional non-sensitive claims.
    """
    now = datetime.now(timezone.utc)
    expire = now + (
        expires_delta or timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    )
    payload: dict[str, Any] = {
        "sub": subject,
        "iat": int(now.timestamp()),
        "exp": int(expire.timestamp()),
        "type": "access",
    }
    if role:
        payload["role"] = role
    if extra_claims:
        payload.update(extra_claims)

    return jwt.encode(payload, settings.JWT_SECRET_KEY, algorithm=ALGORITHM)


def decode_access_token(token: str) -> dict[str, Any]:
    """Decode + verify a JWT.

    Raises:
        jwt.JWTError: when the token is invalid, expired or badly signed.
    """
    return jwt.decode(token, settings.JWT_SECRET_KEY, algorithms=[ALGORITHM])


def token_expiry_seconds() -> int:
    """Access token lifetime in seconds (used by the auth schemas)."""
    return settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60


__all__ = [
    "JWTError",
    "create_access_token",
    "decode_access_token",
    "hash_password",
    "pwd_context",
    "token_expiry_seconds",
    "verify_password",
]