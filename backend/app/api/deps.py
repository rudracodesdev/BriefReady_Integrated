from __future__ import annotations

from fastapi import Depends, Header
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.exceptions import UnauthorizedError
from app.core.security import verify_api_key
from app.db.session import get_db


def require_api_key(
    x_api_key: str | None = Header(default=None, alias="X-API-Key"),
    settings: Settings = Depends(get_settings),
) -> None:
    """Enforce optional X-API-Key authentication when API_ACCESS_TOKEN is configured."""
    if not verify_api_key(x_api_key, settings.api_access_token):
        raise UnauthorizedError("Invalid or missing X-API-Key header.")


DbSession = Session
__all__ = ["get_db", "get_settings", "require_api_key", "DbSession"]
