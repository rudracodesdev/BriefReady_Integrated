from __future__ import annotations

import os
import ssl
from typing import Any, Dict, Generator

from sqlalchemy import Engine, create_engine, event
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.config import Settings, get_settings

_SYSTEM_CA_CANDIDATES = (
    "/etc/ssl/certs/ca-certificates.crt",  # Debian / Ubuntu / Docker python-slim
    "/etc/pki/tls/certs/ca-bundle.crt",    # RHEL / CentOS / Amazon Linux
    "/etc/ssl/cert.pem",                   # Alpine / macOS
)


def _resolve_ca_path(configured_ca: str) -> str | None:
    if configured_ca and configured_ca.strip():
        return configured_ca.strip()
    try:
        import certifi

        ca_path = certifi.where()
        if ca_path and os.path.exists(ca_path):
            return ca_path
    except Exception:
        pass
    for candidate in _SYSTEM_CA_CANDIDATES:
        if os.path.exists(candidate):
            return candidate
    return None


def _build_mysql_ssl_context(ca_path: str | None, verify_cert: bool, verify_identity: bool) -> ssl.SSLContext:
    ctx = ssl.create_default_context(cafile=ca_path if ca_path and os.path.exists(ca_path) else None)
    if not verify_cert:
        ctx.check_hostname = False
        ctx.verify_mode = ssl.CERT_NONE
    else:
        ctx.verify_mode = ssl.CERT_REQUIRED
        ctx.check_hostname = verify_identity
    return ctx


def _prepare_mysql_url_and_ssl(database_url: str, cfg: Settings) -> tuple[str, Dict[str, Any]]:
    """Normalize MySQL/TiDB URLs and build PyMySQL TLS connect_args when required."""
    url = make_url(database_url)
    if url.drivername in {"mysql", "mysql+mysqldb"}:
        url = url.set(drivername="mysql+pymysql")
    query = dict(url.query)

    ssl_ca = query.pop("ssl_ca", None) or cfg.db_ssl_ca
    if isinstance(ssl_ca, tuple):
        ssl_ca = ssl_ca[0]

    raw_ssl_mode = query.pop("ssl-mode", None) or query.pop("ssl_mode", None)
    if isinstance(raw_ssl_mode, tuple):
        raw_ssl_mode = raw_ssl_mode[0]
    raw_ssl_flag = query.pop("ssl", None)
    if isinstance(raw_ssl_flag, tuple):
        raw_ssl_flag = raw_ssl_flag[0]

    raw_verify_cert = query.pop("ssl_verify_cert", None)
    if isinstance(raw_verify_cert, tuple):
        raw_verify_cert = raw_verify_cert[0]
    raw_verify_identity = query.pop("ssl_verify_identity", None)
    if isinstance(raw_verify_identity, tuple):
        raw_verify_identity = raw_verify_identity[0]

    host = (url.host or "").lower()
    is_tidb_cloud = host.endswith(".tidbcloud.com") or "tidbcloud" in host

    if cfg.db_ssl_enabled is not None:
        use_ssl = cfg.db_ssl_enabled
    elif raw_ssl_mode and str(raw_ssl_mode).upper() in {"REQUIRED", "VERIFY_CA", "VERIFY_IDENTITY"}:
        use_ssl = True
    elif raw_ssl_flag is not None and str(raw_ssl_flag).lower() in {"1", "true", "yes", "required"}:
        use_ssl = True
    else:
        use_ssl = is_tidb_cloud or bool(ssl_ca)

    # Ensure utf8mb4 charset for TiDB / MySQL unless explicitly provided.
    if "charset" not in query:
        query["charset"] = "utf8mb4"

    normalized_url = url.set(query=query).render_as_string(hide_password=False)

    connect_args: Dict[str, Any] = {}
    if use_ssl:
        verify_cert = cfg.db_ssl_verify_cert
        if raw_verify_cert is not None:
            verify_cert = str(raw_verify_cert).lower() in {"1", "true", "yes"}
        verify_identity = cfg.db_ssl_verify_identity
        if raw_verify_identity is not None:
            verify_identity = str(raw_verify_identity).lower() in {"1", "true", "yes"}

        ca_path = _resolve_ca_path(str(ssl_ca) if ssl_ca else "")
        connect_args["ssl"] = _build_mysql_ssl_context(ca_path, verify_cert, verify_identity)

    return normalized_url, connect_args


def build_engine(database_url: str, settings: Settings | None = None) -> Engine:
    """Create a portable SQLAlchemy 2.0 engine for MySQL 8.0, TiDB Cloud, or SQLite."""
    cfg = settings or get_settings()
    kwargs: Dict[str, Any] = {"future": True}

    if database_url.startswith("sqlite"):
        kwargs["connect_args"] = {"check_same_thread": False}
        if ":memory:" in database_url:
            kwargs["poolclass"] = StaticPool
    else:
        if database_url.startswith("mysql"):
            database_url, connect_args = _prepare_mysql_url_and_ssl(database_url, cfg)
            if connect_args:
                kwargs["connect_args"] = connect_args
        kwargs["pool_pre_ping"] = True
        kwargs["pool_recycle"] = cfg.db_pool_recycle_seconds
        kwargs["pool_size"] = cfg.db_pool_size
        kwargs["max_overflow"] = cfg.db_max_overflow

    engine = create_engine(database_url, **kwargs)

    if database_url.startswith("sqlite"):
        @event.listens_for(engine, "connect")
        def _enable_sqlite_foreign_keys(dbapi_connection, _connection_record) -> None:
            cursor = dbapi_connection.cursor()
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.close()

    return engine


_engine: Engine | None = None
_SessionLocal: sessionmaker[Session] | None = None


def get_engine() -> Engine:
    global _engine
    if _engine is None:
        settings = get_settings()
        _engine = build_engine(settings.database_url, settings)
    return _engine


def get_session_factory() -> sessionmaker[Session]:
    global _SessionLocal
    if _SessionLocal is None:
        _SessionLocal = sessionmaker(
            bind=get_engine(),
            autoflush=False,
            autocommit=False,
            expire_on_commit=False,
        )
    return _SessionLocal


def configure_database(database_url: str) -> None:
    """Rebind engine and session factory (used by tests or custom launchers)."""
    global _engine, _SessionLocal
    if _engine is not None:
        _engine.dispose()
    _engine = build_engine(database_url)
    _SessionLocal = sessionmaker(
        bind=_engine,
        autoflush=False,
        autocommit=False,
        expire_on_commit=False,
    )


def get_db() -> Generator[Session, None, None]:
    session = get_session_factory()()
    try:
        yield session
    except Exception:
        session.rollback()
        raise
    finally:
        session.close()
