from __future__ import annotations

from functools import lru_cache
from typing import List

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Typed application settings loaded from environment variables or .env."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    app_name: str = "BriefReady API"
    app_env: str = "development"
    debug: bool = False
    api_v1_prefix: str = "/api/v1"

    database_url: str = "sqlite:///./briefready.db"
    db_pool_size: int = 10
    db_max_overflow: int = 20
    db_pool_recycle_seconds: int = 300
    db_ssl_enabled: bool | None = None
    db_ssl_ca: str = ""
    db_ssl_verify_cert: bool = True
    db_ssl_verify_identity: bool = True
    auto_create_tables: bool = True

    gemini_api_key: str = ""
    groq_api_key: str = ""

    gemini_model: str = "gemini-3.5-flash-lite"
    gemini_fallback_models: str = (
        "gemini-3.1-flash-lite,gemini-3.8-flash,gemini-3.6-flash,"
        "gemini-helium,gemini-4-hydrogen,gemini-3-flash-preview,"
        "gemini-2.5-flash-lite,gemma-4-31b-it,gemma-4-26b-a4b-it"
    )
    gemini_base_url: str = "https://generativelanguage.googleapis.com/v1beta"
    gemini_timeout_seconds: float = 0.0
    gemini_max_retries: int = 1

    api_access_token: str = ""

    cors_origins: str = (
        "http://localhost:3000,http://127.0.0.1:3000,"
        "http://localhost:5500,http://127.0.0.1:5500,"
        "http://localhost:8000,http://127.0.0.1:8000,"
        "https://mouktikpanda1648.github.io"
    )
    cors_origin_regex: str = r"^https://([a-z0-9-]+\.)*vercel\.app$"

    max_request_chars: int = 25000
    max_reply_chars: int = 25000
    max_findings_per_request: int = 80
    default_mask_pii: bool = True
    rate_limit_enabled: bool = True
    rate_limit_requests_per_minute: int = 40
    public_app_base_url: str = ""

    @field_validator("api_v1_prefix")
    @classmethod
    def _normalize_prefix(cls, value: str) -> str:
        cleaned = (value or "/api/v1").strip()
        if not cleaned.startswith("/"):
            cleaned = "/" + cleaned
        return cleaned.rstrip("/")

    @field_validator("gemini_base_url")
    @classmethod
    def _normalize_gemini_url(cls, value: str) -> str:
        return value.strip().rstrip("/")

    @field_validator("database_url")
    @classmethod
    def _fallback_dummy_db(cls, value: str) -> str:
        raw = (value or "").strip()
        if not raw or any(tok in raw.lower() for tok in ("dummy_user", "dummy_password", "dummy_database", "placeholder", "your_db")):
            return "sqlite:///./briefready.db"
        return raw

    @property
    def cors_origin_list(self) -> List[str]:
        items = [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]
        return items or ["http://localhost:5500"]

    @property
    def gemini_configured(self) -> bool:
        key = (self.gemini_api_key or "").strip()
        if not key or len(key) < 12:
            return False
        lower = key.lower()
        placeholders = ("dummy", "replace_me", "your_gemini", "your_api_key", "placeholder", "example", "changeme")
        return not any(p in lower for p in placeholders)

    @property
    def groq_configured(self) -> bool:
        key = (self.groq_api_key or "").strip()
        if not key or len(key) < 12:
            return False
        lower = key.lower()
        return not any(p in lower for p in ("dummy", "replace_me", "your_groq", "placeholder", "example"))


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
