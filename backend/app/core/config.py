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

    database_url: str = "sqlite:///./briefready_local.db"
    db_pool_size: int = 10
    db_max_overflow: int = 20
    db_pool_recycle_seconds: int = 300
    db_ssl_enabled: bool | None = None
    db_ssl_ca: str = ""
    db_ssl_verify_cert: bool = True
    db_ssl_verify_identity: bool = True
    auto_create_tables: bool = True

    gemini_api_key: str = ""
    gemini_model: str = "gemini-4-hydrogen"
    gemini_fallback_models: str = (
        "gemini-4-hydrogen,gemini-3.8-flash,gemini-3.7-flash,gemini-3.6-flash,gemini-3.5-flash-lite,gemini-2.5-flash,gemini-2.0-flash"
    )
    gemini_base_url: str = "https://generativelanguage.googleapis.com/v1beta"
    gemini_timeout_seconds: float = 0.0
    gemini_max_retries: int = 0

    api_access_token: str = ""

    cors_origins: str = (
        "http://localhost:3000,http://127.0.0.1:3000,"
        "http://localhost:5500,http://127.0.0.1:5500,"
        "http://localhost:8000,http://127.0.0.1:8000,"
        "https://mouktikpanda1648.github.io"
    )

    max_request_chars: int = 25000
    max_reply_chars: int = 25000
    max_findings_per_request: int = 80
    default_mask_pii: bool = True
    rate_limit_enabled: bool = True
    rate_limit_requests_per_minute: int = 15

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

    @property
    def cors_origin_list(self) -> List[str]:
        items = [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]
        return items or ["http://localhost:5500"]

    @property
    def gemini_configured(self) -> bool:
        return bool(self.gemini_api_key and self.gemini_api_key.strip())


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
