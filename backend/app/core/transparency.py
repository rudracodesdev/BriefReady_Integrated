from __future__ import annotations

from typing import TYPE_CHECKING, Any, Dict

if TYPE_CHECKING:
    from app.core.config import Settings

AI_LIMITATIONS_STATEMENT = (
    "BriefReady is a decision-support tool, not an autonomous authority on project scope. "
    "Users remain responsible for reviewing extracted findings and obtaining client confirmation."
)

OPEN_SOURCE_STACK = [
    {"name": "FastAPI", "purpose": "Async REST API framework and OpenAPI schema generation"},
    {"name": "Pydantic v2", "purpose": "Strict input/output validation and schema enforcement"},
    {"name": "SQLAlchemy 2.0", "purpose": "Parameterised ORM abstraction and transaction management"},
    {"name": "PyMySQL", "purpose": "MySQL 8.0 / TiDB Cloud database driver (with TLS support)"},
    {"name": "HTTPX", "purpose": "Async Gemini API client and automated API testing"},
    {"name": "Pytest", "purpose": "Automated validation and regression test suite"},
]


def build_ai_disclosure(
    *,
    engine_used: str,
    fallback_used: bool,
    fallback_reason: str | None = None,
    pii_masked: bool = True,
    gemini_model: str = "gemini-3.5-flash-lite",
) -> Dict[str, Any]:
    is_gemini = engine_used.startswith("gemini")
    return {
        "external_ai_provider": "Google Gemini API" if is_gemini else "None (local rule engine)",
        "gemini_model": engine_used.split(":", 1)[1] if ":" in engine_used else (gemini_model if is_gemini else None),
        "extraction_engine": engine_used,
        "fallback_used": fallback_used,
        "fallback_reason": fallback_reason,
        "pii_masked_before_external_ai": pii_masked,
        "limitations_statement": AI_LIMITATIONS_STATEMENT,
        "human_review_required": True,
    }


def get_transparency_metadata(settings: Settings) -> Dict[str, Any]:
    from app.services.gemini_client import get_model_chain_status

    return {
        "product": "BriefReady",
        "team": "Team Kajazz",
        "version": "1.0.0",
        "ai_provider": "Google Gemini API (+ Gemma 4 fallback)",
        "gemini_configured": settings.gemini_configured,
        "gemini_model": settings.gemini_model,
        "model_chain": get_model_chain_status(settings),
        "deterministic_fallback_available": True,
        "privacy_controls": {
            "default_mask_pii": settings.default_mask_pii,
            "masked_entities": ["email_addresses", "phone_numbers", "client_names", "company_names", "payment_cards", "api_secrets"],
            "persist_redacted_only_supported": True,
            "user_project_deletion_supported": True,
            "server_side_api_keys_only": True,
        },
        "data_lifecycle": {
            "sent_to_gemini": "Pasted request text (PII-masked when enabled) over HTTPS only.",
            "stored_in_mysql": "Structured briefs, source quotes, reply history, alerts, versions, and approvals.",
            "user_control": "Projects and all dependent records can be permanently deleted at any time.",
        },
        "limitations_statement": AI_LIMITATIONS_STATEMENT,
        "open_source_libraries": OPEN_SOURCE_STACK,
    }
