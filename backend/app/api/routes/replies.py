from __future__ import annotations

from typing import Any, Dict, List

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_db, require_api_key, require_project_access
from app.api.routes.projects import serialize_project_detail
from app.core.config import Settings, get_settings
from app.core.exceptions import NotFoundError, PayloadTooLargeError
from app.db.models import BriefVersion
from app.schemas.api import BriefVersionOut, ClientReplyRequest, ReplyProcessResponse
from app.services.pipeline import get_project_or_404, process_client_reply
from app.services.versioning import compute_version_diff

router = APIRouter(
    prefix="/api/v1/projects/{project_id}",
    tags=["Replies & Version History"],
    dependencies=[Depends(require_api_key), Depends(require_project_access)],
)


@router.post("/replies", response_model=ReplyProcessResponse, summary="Process a client follow-up reply idempotently and re-audit scope")
async def submit_client_reply(
    project_id: str,
    payload: ClientReplyRequest,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> ReplyProcessResponse:
    if len(payload.reply_text) > settings.max_reply_chars:
        raise PayloadTooLargeError(
            f"reply_text exceeds maximum allowed length of {settings.max_reply_chars} characters.",
            limit=settings.max_reply_chars,
        )
    project = get_project_or_404(db, project_id)
    mask_pii_flag = project.mask_pii_default if payload.mask_pii is None else payload.mask_pii

    dup, reason, msg, diff = await process_client_reply(
        db=db,
        project=project,
        reply_text=payload.reply_text,
        sender_label=payload.sender_label,
        mask_pii_enabled=mask_pii_flag,
        use_ai=payload.use_ai,
        idempotency_key=payload.idempotency_key,
        settings=settings,
    )
    if not dup:
        db.commit()
    db.refresh(project)
    db.refresh(msg)
    return ReplyProcessResponse(
        duplicate_detected=dup,
        idempotency_reason=reason,
        message=msg,
        version_number=project.current_version,
        diff_from_previous=diff,
        project=serialize_project_detail(project),
    )


@router.get("/versions", response_model=List[BriefVersionOut], summary="List immutable brief version snapshots")
def list_versions(project_id: str, db: Session = Depends(get_db)) -> List[BriefVersion]:
    get_project_or_404(db, project_id)
    stmt = (
        select(BriefVersion)
        .where(BriefVersion.project_id == project_id)
        .order_by(BriefVersion.version_number)
    )
    return list(db.scalars(stmt).all())


@router.get("/versions/diff", summary="Compare two brief versions side-by-side")
def compare_versions(
    project_id: str,
    from_version: int = Query(..., ge=1),
    to_version: int = Query(..., ge=1),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    get_project_or_404(db, project_id)
    v_from = db.scalars(
        select(BriefVersion).where(
            BriefVersion.project_id == project_id,
            BriefVersion.version_number == from_version,
        )
    ).first()
    v_to = db.scalars(
        select(BriefVersion).where(
            BriefVersion.project_id == project_id,
            BriefVersion.version_number == to_version,
        )
    ).first()
    if v_from is None:
        raise NotFoundError("BriefVersion", f"v{from_version}")
    if v_to is None:
        raise NotFoundError("BriefVersion", f"v{to_version}")
    return compute_version_diff(
        v_from.snapshot_data,
        v_to.snapshot_data,
        from_version=v_from.version_number,
        to_version=v_to.version_number,
    )
