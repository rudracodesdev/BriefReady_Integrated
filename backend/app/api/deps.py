from __future__ import annotations

from typing import Optional

from fastapi import Depends, Header
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.exceptions import BriefReadyError, UnauthorizedError
from app.core.security import verify_api_key
from app.db.models import UserProjectLink
from app.db.session import get_db
from app.services.auth_service import extract_bearer_token, resolve_user_from_token


def require_api_key(
    x_api_key: str | None = Header(default=None, alias="X-API-Key"),
    settings: Settings = Depends(get_settings),
) -> None:
    """Enforce optional X-API-Key authentication when API_ACCESS_TOKEN is configured."""
    if not verify_api_key(x_api_key, settings.api_access_token):
        raise UnauthorizedError("Invalid or missing X-API-Key header.")


def require_project_access(
    project_id: str,
    authorization: Optional[str] = Header(default=None),
    db: Session = Depends(get_db),
) -> None:
    """Block unauthorized cross-profile access on every project-scoped route (BOLA/IDOR guard)."""
    link = db.scalars(select(UserProjectLink).where(UserProjectLink.project_id == project_id)).first()
    if link is None:
        # Unclaimed guest-created project stays reachable by its creator tab via unguessable UUID.
        return
    user = resolve_user_from_token(db, extract_bearer_token(authorization))
    if user is None or link.user_id != user.id:
        raise BriefReadyError("You do not have access to this profile's project.", status_code=403, code="forbidden")


DbSession = Session
__all__ = ["get_db", "get_settings", "require_api_key", "require_project_access", "DbSession"]
