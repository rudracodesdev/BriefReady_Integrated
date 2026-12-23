from __future__ import annotations

from sqlalchemy import Engine

from app.db.base import Base
# Ensure all ORM models are registered on Base.metadata before create_all.
from app.db import models as _models  # noqa: F401


def init_db(engine: Engine) -> None:
    """Create missing relational tables safely (idempotent)."""
    Base.metadata.create_all(bind=engine)
