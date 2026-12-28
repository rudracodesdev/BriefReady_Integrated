from __future__ import annotations

from typing import List

from fastapi import APIRouter, Depends, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_db, require_api_key, require_project_access
from app.core.enums import ApprovalDecision, DraftStatus, ReviewProfilePreset
from app.core.exceptions import ApprovalBlockedError
from app.db.models import ApprovalEvent
from app.schemas.api import (
    ApprovalCheckOut,
    ApprovalEventOut,
    ApprovalSubmitRequest,
    ReviewProfileOut,
    ReviewProfileUpdateRequest,
)
from app.services.approval_service import PROFILE_PRESETS, evaluate_approval_blockers
from app.services.pipeline import ensure_review_profile, get_project_or_404

router = APIRouter(
    prefix="/api/v1/projects/{project_id}",
    tags=["Review Profile & Approvals"],
    dependencies=[Depends(require_api_key), Depends(require_project_access)],
)


@router.get("/review-profile", response_model=ReviewProfileOut, summary="Get project-specific review profile rules")
def get_review_profile(project_id: str, db: Session = Depends(get_db)) -> ReviewProfileOut:
    project = get_project_or_404(db, project_id)
    if project.review_profile is not None:
        return ReviewProfileOut.model_validate(project.review_profile)
    # Return default profile without mutating DB on GET.
    from app.services.approval_service import PROFILE_PRESETS

    defaults = PROFILE_PRESETS["freelancer_standard"]
    return ReviewProfileOut(
        id="default",
        project_id=project.id,
        profile_name="freelancer_standard",
        updated_at=project.updated_at,
        **defaults,
    )


@router.put("/review-profile", response_model=ReviewProfileOut, summary="Configure project review profile preset or custom thresholds")
def update_review_profile(
    project_id: str,
    payload: ReviewProfileUpdateRequest,
    db: Session = Depends(get_db),
) -> ReviewProfileOut:
    project = get_project_or_404(db, project_id)
    profile = ensure_review_profile(db, project)
    data = payload.model_dump(exclude_unset=True)

    preset = data.pop("profile_name", None)
    if preset is not None:
        profile.profile_name = preset.value
        if preset != ReviewProfilePreset.CUSTOM and preset.value in PROFILE_PRESETS:
            for k, v in PROFILE_PRESETS[preset.value].items():
                setattr(profile, k, v)

    for key, value in data.items():
        if value is not None:
            setattr(profile, key, value)
    if data and preset is None:
        profile.profile_name = ReviewProfilePreset.CUSTOM.value

    blockers = evaluate_approval_blockers(
        profile=profile,
        findings=project.findings,
        alerts=project.alerts,
        readiness_score=project.readiness_score,
    )
    if project.draft_status != DraftStatus.APPROVED.value:
        project.draft_status = (
            DraftStatus.READY_FOR_REVIEW.value
            if not blockers
            else DraftStatus.PENDING_CLIENT_CLARIFICATION.value
        )

    db.commit()
    db.refresh(profile)
    return ReviewProfileOut.model_validate(profile)


@router.get("/approvals/check", response_model=ApprovalCheckOut, summary="Evaluate blocker-based sign-off readiness")
def check_signoff_readiness(project_id: str, db: Session = Depends(get_db)) -> ApprovalCheckOut:
    project = get_project_or_404(db, project_id)
    profile = ensure_review_profile(db, project)
    db.flush()
    blockers = evaluate_approval_blockers(
        profile=profile,
        findings=project.findings,
        alerts=project.alerts,
        readiness_score=project.readiness_score,
    )
    return ApprovalCheckOut(
        project_id=project.id,
        version_number=project.current_version,
        can_approve=(len(blockers) == 0),
        readiness_score=project.readiness_score,
        risk_level=project.risk_level,
        profile_name=profile.profile_name,
        blocker_count=len(blockers),
        blockers=blockers,
    )


@router.post(
    "/approvals",
    response_model=ApprovalEventOut,
    status_code=status.HTTP_201_CREATED,
    summary="Record a manual client approval decision (enforces blocker gate for approval)",
)
def submit_approval(
    project_id: str,
    payload: ApprovalSubmitRequest,
    db: Session = Depends(get_db),
) -> ApprovalEvent:
    project = get_project_or_404(db, project_id)
    profile = ensure_review_profile(db, project)
    blockers = evaluate_approval_blockers(
        profile=profile,
        findings=project.findings,
        alerts=project.alerts,
        readiness_score=project.readiness_score,
    )

    # Hard gate: open P1 blockers (and active review-profile rules) block sign-off.
    if payload.decision == ApprovalDecision.APPROVED and blockers:
        raise ApprovalBlockedError(blockers)

    event = ApprovalEvent(
        project_id=project.id,
        version_number=project.current_version,
        decision=payload.decision.value,
        approver_name=payload.approver_name,
        approver_role=payload.approver_role.value,
        notes=payload.notes,
        blocker_snapshot=blockers,
        readiness_score_at_decision=project.readiness_score,
    )
    db.add(event)

    if payload.decision == ApprovalDecision.APPROVED:
        project.draft_status = DraftStatus.APPROVED.value
    elif payload.decision == ApprovalDecision.CHANGES_REQUESTED:
        project.draft_status = DraftStatus.CHANGES_REQUESTED.value
    else:
        project.draft_status = DraftStatus.REJECTED.value

    db.commit()
    db.refresh(event)
    return event


@router.get("/approvals", response_model=List[ApprovalEventOut], summary="List approval history for this project")
def list_approvals(project_id: str, db: Session = Depends(get_db)) -> List[ApprovalEvent]:
    get_project_or_404(db, project_id)
    stmt = (
        select(ApprovalEvent)
        .where(ApprovalEvent.project_id == project_id)
        .order_by(ApprovalEvent.created_at.desc())
    )
    return list(db.scalars(stmt).all())
