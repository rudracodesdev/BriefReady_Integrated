from __future__ import annotations

import hashlib
import hmac
import secrets
from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import Header
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.db.models import UserAccount, UserSession

SESSION_TTL_DAYS = 7
PBKDF2_ITERATIONS = 200_000

DEMO_ACCOUNTS = (
    {
        "name": "Demo Builder",
        "email": "builder@briefready.demo",
        "password": "Demo@1234",
        "role": "builder",
    },
    {
        "name": "Demo Client",
        "email": "client@briefready.demo",
        "password": "Demo@1234",
        "role": "client",
    },
)


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def hash_password(password: str) -> str:
    """Hash password using stdlib PBKDF2-HMAC-SHA256 with a random 16-byte salt."""
    salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac(
        "sha256",
        password.encode("utf-8"),
        salt.encode("ascii"),
        PBKDF2_ITERATIONS,
    ).hex()
    return f"pbkdf2_sha256${PBKDF2_ITERATIONS}${salt}${digest}"


def verify_password(password: str, stored_hash: str) -> bool:
    """Constant-time PBKDF2 password verification."""
    parts = (stored_hash or "").split("$")
    if len(parts) != 4 or parts[0] != "pbkdf2_sha256":
        return False
    try:
        iterations = int(parts[1])
        salt = parts[2]
        expected_hex = parts[3]
    except ValueError:
        return False
    actual_hex = hashlib.pbkdf2_hmac(
        "sha256",
        password.encode("utf-8"),
        salt.encode("ascii"),
        iterations,
    ).hex()
    return hmac.compare_digest(actual_hex, expected_hex)


def hash_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def serialize_user(user: UserAccount) -> dict:
    return {
        "id": user.id,
        "name": user.name,
        "email": user.email,
        "role": user.role,
        "role_label": "Client" if user.role == "client" else "Agency / Team",
        "is_demo": bool(user.is_demo),
        "created_at": user.created_at.isoformat() if user.created_at else None,
    }


def ensure_demo_users(db: Session) -> dict[str, UserAccount]:
    """Idempotently seed the two clearly displayed hackathon demo accounts."""
    result: dict[str, UserAccount] = {}
    changed = False
    for spec in DEMO_ACCOUNTS:
        email = spec["email"].lower()
        existing = db.scalars(select(UserAccount).where(UserAccount.email == email)).first()
        if existing is None:
            existing = UserAccount(
                name=spec["name"],
                email=email,
                password_hash=hash_password(spec["password"]),
                role=spec["role"],
                is_demo=True,
            )
            db.add(existing)
            changed = True
        result[spec["role"]] = existing
    if changed:
        try:
            db.commit()
        except IntegrityError:
            db.rollback()
        for spec in DEMO_ACCOUNTS:
            rec = db.scalars(select(UserAccount).where(UserAccount.email == spec["email"].lower())).first()
            if rec is not None:
                result[spec["role"]] = rec
    return result


def prune_expired_sessions(db: Session) -> None:
    try:
        db.execute(delete(UserSession).where(UserSession.expires_at < _utcnow()))
        db.commit()
    except Exception:
        db.rollback()


def create_session(db: Session, user: UserAccount) -> tuple[str, datetime]:
    """Create a 7-day opaque session token and persist only its SHA-256 hash."""
    raw_token = secrets.token_urlsafe(32)
    expires_at = _utcnow() + timedelta(days=SESSION_TTL_DAYS)
    rec = UserSession(
        user_id=user.id,
        token_hash=hash_token(raw_token),
        expires_at=expires_at,
    )
    db.add(rec)
    db.commit()
    return raw_token, expires_at


def extract_bearer_token(authorization: Optional[str]) -> Optional[str]:
    if not authorization:
        return None
    parts = authorization.strip().split(None, 1)
    if len(parts) == 2 and parts[0].lower() == "bearer" and parts[1].strip():
        return parts[1].strip()
    return None


def resolve_user_from_token(db: Session, raw_token: Optional[str]) -> Optional[UserAccount]:
    if not raw_token:
        return None
    th = hash_token(raw_token)
    session = db.scalars(select(UserSession).where(UserSession.token_hash == th)).first()
    if session is None:
        return None
    exp = session.expires_at
    if exp is not None:
        if exp.tzinfo is None:
            exp = exp.replace(tzinfo=timezone.utc)
        if exp < _utcnow():
            db.delete(session)
            db.commit()
            return None
    return db.scalars(select(UserAccount).where(UserAccount.id == session.user_id)).first()


def get_optional_user(db: Session, authorization: Optional[str] = Header(default=None)) -> Optional[UserAccount]:
    return resolve_user_from_token(db, extract_bearer_token(authorization))
