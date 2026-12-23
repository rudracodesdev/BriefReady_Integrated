from __future__ import annotations

from typing import Any, Dict, List

from fastapi import APIRouter, Depends
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.transparency import get_transparency_metadata
from app.data.samples import SAMPLE_REQUESTS
from app.data.templates import PROJECT_TEMPLATES
from app.data.vague_terms import VAGUE_TERM_RULES
from app.db.session import get_db

router = APIRouter(tags=["System & Metadata"])


@router.get("/health", summary="Liveness check")
def health_check(settings: Settings = Depends(get_settings)) -> Dict[str, Any]:
    return {
        "status": "ok",
        "service": settings.app_name,
        "environment": settings.app_env,
        "version": "1.0.0",
    }


@router.get("/ready", summary="Database readiness check")
def readiness_check(db: Session = Depends(get_db)) -> JSONResponse:
    try:
        db.execute(text("SELECT 1"))
        return JSONResponse(status_code=200, content={"status": "ready", "database": "ok"})
    except Exception:
        return JSONResponse(
            status_code=503,
            content={"status": "not_ready", "database": "unreachable"},
        )


@router.get("/api/v1/meta/transparency", summary="AI disclosure, privacy lifecycle, and open-source stack")
def transparency_info(settings: Settings = Depends(get_settings)) -> Dict[str, Any]:
    return get_transparency_metadata(settings)


@router.get("/api/v1/samples", summary="Curated sample client requests and follow-up replies")
def list_samples() -> Dict[str, List[Dict[str, Any]]]:
    return {"samples": SAMPLE_REQUESTS}


@router.get("/api/v1/templates", summary="Project-type templates used for missing-decision gap detection")
def list_templates() -> Dict[str, List[Dict[str, Any]]]:
    items: List[Dict[str, Any]] = []
    for tpl in PROJECT_TEMPLATES.values():
        items.append(
            {
                "project_type": tpl.project_type,
                "label": tpl.label,
                "summary": tpl.summary,
                "baseline_complexity_days": tpl.baseline_complexity_days,
                "expected_decisions": [
                    {
                        "canonical_key": d.canonical_key,
                        "category": d.category,
                        "title": d.title,
                        "priority": d.priority,
                        "question": d.question,
                    }
                    for d in tpl.expected_decisions
                ],
            }
        )
    return {"templates": items}


@router.get("/api/v1/vague-terms", summary="Deterministic vague-language dictionary")
def list_vague_terms() -> Dict[str, Any]:
    return {
        "count": len(VAGUE_TERM_RULES),
        "terms": [
            {
                "term": r.term,
                "category": r.category,
                "severity": r.severity,
                "is_hedge": r.is_hedge,
                "suggestion": r.suggestion,
            }
            for r in VAGUE_TERM_RULES
        ],
    }
