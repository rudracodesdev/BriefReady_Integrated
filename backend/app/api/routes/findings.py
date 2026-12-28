from __future__ import annotations

from typing import List, Optional

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_db, require_api_key, require_project_access
from app.core.enums import FindingCategory, FindingOrigin, RequirementStatus
from app.core.exceptions import ConflictError, NotFoundError
from app.db.models import (
    ClarificationQuestion,
    DeliverableItem,
    RequirementFinding,
    ScopeAlert,
)
from app.schemas.api import (
    AlertUpdateRequest,
    DeleteResponse,
    DeliverableCreateRequest,
    DeliverableOut,
    DeliverableUpdateRequest,
    FindingOut,
    FindingUpdateRequest,
    QuestionOut,
    QuestionUpdateRequest,
    ScopeAlertOut,
)
from app.services.pipeline import get_project_or_404, refresh_after_human_edit
from app.services.verifier import find_verified_span

router = APIRouter(
    prefix="/api/v1/projects/{project_id}",
    tags=["Findings, Checklist & Questions"],
    dependencies=[Depends(require_api_key), Depends(require_project_access)],
)


# ---------------------------------------------------------------------------
# Findings
# ---------------------------------------------------------------------------
@router.get("/findings", response_model=List[FindingOut], summary="List findings with optional status/priority filters")
def list_findings(
    project_id: str,
    status_filter: Optional[str] = Query(default=None, alias="status"),
    priority: Optional[str] = Query(default=None),
    needs_review: Optional[bool] = Query(default=None),
    db: Session = Depends(get_db),
) -> List[RequirementFinding]:
    get_project_or_404(db, project_id)
    stmt = select(RequirementFinding).where(RequirementFinding.project_id == project_id)
    if status_filter:
        stmt = stmt.where(RequirementFinding.status == status_filter)
    if priority:
        stmt = stmt.where(RequirementFinding.priority == priority.upper())
    if needs_review is not None:
        stmt = stmt.where(RequirementFinding.needs_human_review == needs_review)
    stmt = stmt.order_by(RequirementFinding.priority, RequirementFinding.created_at)
    return list(db.scalars(stmt).all())


@router.patch("/findings/{finding_id}", response_model=FindingOut, summary="Review or edit a requirement finding")
def update_finding(
    project_id: str,
    finding_id: str,
    payload: FindingUpdateRequest,
    db: Session = Depends(get_db),
) -> RequirementFinding:
    project = get_project_or_404(db, project_id)
    finding = db.scalars(
        select(RequirementFinding).where(
            RequirementFinding.id == finding_id,
            RequirementFinding.project_id == project_id,
        )
    ).first()
    if finding is None:
        raise NotFoundError("Finding", finding_id)

    data = payload.model_dump(exclude_unset=True)

    # Guardrail: missing-decision gaps cannot silently become confirmed without human confirmation notes or verified quote.
    if data.get("status") == RequirementStatus.CONFIRMED and finding.is_gap_detected:
        has_quote = bool((data.get("evidence_quote") or finding.evidence_quote or "").strip())
        has_note = bool((data.get("human_notes") or finding.human_notes or "").strip())
        if not (has_quote or has_note):
            raise ConflictError(
                "Missing items cannot be marked confirmed without a supporting quote or explicit human_notes documenting client confirmation.",
                code="missing_confirmation_required",
            )

    if "evidence_quote" in data and data["evidence_quote"] is not None:
        new_quote = data["evidence_quote"].strip()
        finding.evidence_quote = new_quote
        # Re-verify edited quote against stored source messages.
        verified_any = False
        for msg in project.messages:
            ok, start, end, verbatim = find_verified_span(msg.raw_text, new_quote)
            if ok:
                finding.evidence_quote = verbatim
                finding.evidence_char_start = start
                finding.evidence_char_end = end
                finding.evidence_span_valid = True
                finding.evidence_support_valid = True
                finding.evidence_verified = True
                finding.verification_reason = "Verified against stored project message during human edit."
                finding.source_message_id = msg.id
                verified_any = True
                break
        if not verified_any:
            finding.evidence_char_start = None
            finding.evidence_char_end = None
            finding.evidence_span_valid = False
            finding.evidence_support_valid = False
            finding.evidence_verified = False
            finding.needs_human_review = True
            finding.verification_reason = "Edited quote did not match any stored source message verbatim."

    has_manual_claim_edit = any(
        field_name in data and data[field_name] is not None
        for field_name in ("title", "description")
    )
    was_confirmed_quoted = (
        finding.status == RequirementStatus.CONFIRMED.value and bool(finding.evidence_quote)
    )
    explicit_new_quote = "evidence_quote" in data and data["evidence_quote"] is not None

    for field_name in ("title", "description", "recommended_action", "human_notes", "is_scope_deferred"):
        if field_name in data and data[field_name] is not None:
            setattr(finding, field_name, data[field_name])

    # Edit provenance guardrail: if a user modifies a confirmed finding's wording without
    # providing a matching replacement quote, do NOT falsely keep the old client quote attached.
    if has_manual_claim_edit and was_confirmed_quoted and not explicit_new_quote:
        old_quote = finding.evidence_quote
        history = list(finding.evidence_history or [])
        history.append(
            {
                "version": project.current_version + 1,
                "action": "edited_by_you",
                "previous_quote": old_quote,
                "note": "Manual edit detached original client quote to preserve provenance.",
            }
        )
        finding.evidence_history = history
        finding.evidence_quote = None
        finding.evidence_char_start = None
        finding.evidence_char_end = None
        finding.evidence_span_valid = False
        finding.evidence_support_valid = False
        finding.evidence_verified = False
        finding.origin = FindingOrigin.HUMAN.value
        finding.verification_reason = "Edited by You — original client quote archived to avoid false attribution."

    if "status" in data and data["status"] is not None:
        finding.status = data["status"].value
        if data["status"] == RequirementStatus.CONFIRMED:
            finding.is_gap_detected = False
            finding.origin = FindingOrigin.HUMAN.value if finding.origin == FindingOrigin.TEMPLATE_GAP.value else finding.origin
    if "priority" in data and data["priority"] is not None:
        finding.priority = data["priority"].value
    if "phase" in data and data["phase"] is not None:
        finding.phase = data["phase"].value

    if "human_reviewed" in data and data["human_reviewed"] is not None:
        finding.human_reviewed = data["human_reviewed"]
        if data["human_reviewed"]:
            finding.needs_human_review = False
    elif data.get("status") is not None:
        finding.human_reviewed = True
        finding.needs_human_review = False

    finding.last_updated_version = project.current_version + 1

    # Sync project-level content_owner note if manually confirmed.
    if finding.category == FindingCategory.CONTENT_OWNERSHIP.value and finding.status == RequirementStatus.CONFIRMED.value and finding.human_notes and not project.content_owner:
        project.content_owner = finding.human_notes[:160]

    refresh_after_human_edit(
        db=db,
        project=project,
        change_summary=f"Finding '{finding.title}' updated via human review.",
    )
    db.commit()
    db.refresh(finding)
    return finding


# ---------------------------------------------------------------------------
# Deliverables Checklist CRUD
# ---------------------------------------------------------------------------
@router.get("/deliverables", response_model=List[DeliverableOut], summary="List editable deliverables checklist")
def list_deliverables(project_id: str, db: Session = Depends(get_db)) -> List[DeliverableItem]:
    project = get_project_or_404(db, project_id)
    return list(project.deliverables)


@router.post("/deliverables", response_model=DeliverableOut, status_code=status.HTTP_201_CREATED, summary="Add a custom deliverable task")
def create_deliverable(
    project_id: str,
    payload: DeliverableCreateRequest,
    db: Session = Depends(get_db),
) -> DeliverableItem:
    project = get_project_or_404(db, project_id)
    next_order = max((d.sort_order for d in project.deliverables), default=-1) + 1
    item = DeliverableItem(
        project_id=project.id,
        title=payload.title,
        details=payload.details,
        phase=payload.phase.value,
        status=payload.status.value,
        owner=payload.owner,
        due_date=payload.due_date,
        is_confirmed=payload.is_confirmed,
        is_custom=True,
        sort_order=next_order,
    )
    db.add(item)
    db.commit()
    db.refresh(item)
    return item


@router.patch("/deliverables/{deliverable_id}", response_model=DeliverableOut, summary="Edit a deliverable checklist item")
def update_deliverable(
    project_id: str,
    deliverable_id: str,
    payload: DeliverableUpdateRequest,
    db: Session = Depends(get_db),
) -> DeliverableItem:
    get_project_or_404(db, project_id)
    item = db.scalars(
        select(DeliverableItem).where(
            DeliverableItem.id == deliverable_id,
            DeliverableItem.project_id == project_id,
        )
    ).first()
    if item is None:
        raise NotFoundError("Deliverable", deliverable_id)

    for key, value in payload.model_dump(exclude_unset=True).items():
        if key in {"phase", "status"} and value is not None:
            setattr(item, key, value.value)
        else:
            setattr(item, key, value)
    db.commit()
    db.refresh(item)
    return item


@router.delete("/deliverables/{deliverable_id}", response_model=DeleteResponse, summary="Remove a deliverable checklist item")
def delete_deliverable(
    project_id: str,
    deliverable_id: str,
    db: Session = Depends(get_db),
) -> DeleteResponse:
    get_project_or_404(db, project_id)
    item = db.scalars(
        select(DeliverableItem).where(
            DeliverableItem.id == deliverable_id,
            DeliverableItem.project_id == project_id,
        )
    ).first()
    if item is None:
        raise NotFoundError("Deliverable", deliverable_id)
    db.delete(item)
    db.commit()
    return DeleteResponse(deleted=True, resource="deliverable", id=deliverable_id)


# ---------------------------------------------------------------------------
# Clarification Questions
# ---------------------------------------------------------------------------
@router.get("/questions", response_model=List[QuestionOut], summary="List prioritised clarification questions")
def list_questions(
    project_id: str,
    status_filter: Optional[str] = Query(default=None, alias="status"),
    db: Session = Depends(get_db),
) -> List[ClarificationQuestion]:
    get_project_or_404(db, project_id)
    stmt = select(ClarificationQuestion).where(ClarificationQuestion.project_id == project_id)
    if status_filter:
        stmt = stmt.where(ClarificationQuestion.status == status_filter)
    stmt = stmt.order_by(ClarificationQuestion.priority, ClarificationQuestion.sort_order)
    return list(db.scalars(stmt).all())


@router.patch("/questions/{question_id}", response_model=QuestionOut, summary="Edit, answer, or dismiss a clarification question")
def update_question(
    project_id: str,
    question_id: str,
    payload: QuestionUpdateRequest,
    db: Session = Depends(get_db),
) -> ClarificationQuestion:
    get_project_or_404(db, project_id)
    question = db.scalars(
        select(ClarificationQuestion).where(
            ClarificationQuestion.id == question_id,
            ClarificationQuestion.project_id == project_id,
        )
    ).first()
    if question is None:
        raise NotFoundError("ClarificationQuestion", question_id)

    for key, value in payload.model_dump(exclude_unset=True).items():
        if key in {"priority", "status"} and value is not None:
            setattr(question, key, value.value)
        else:
            setattr(question, key, value)
    db.commit()
    db.refresh(question)
    return question


# ---------------------------------------------------------------------------
# Scope Alerts
# ---------------------------------------------------------------------------
@router.get("/alerts", response_model=List[ScopeAlertOut], summary="List scope, deadline, budget, and evidence alerts")
def list_alerts(
    project_id: str,
    include_resolved: bool = Query(default=True),
    db: Session = Depends(get_db),
) -> List[ScopeAlert]:
    get_project_or_404(db, project_id)
    stmt = select(ScopeAlert).where(ScopeAlert.project_id == project_id)
    if not include_resolved:
        stmt = stmt.where(ScopeAlert.is_resolved.is_(False))
    stmt = stmt.order_by(ScopeAlert.is_resolved, ScopeAlert.created_at.desc())
    return list(db.scalars(stmt).all())


@router.patch("/alerts/{alert_id}", response_model=ScopeAlertOut, summary="Resolve or reopen a scope intelligence alert")
def update_alert(
    project_id: str,
    alert_id: str,
    payload: AlertUpdateRequest,
    db: Session = Depends(get_db),
) -> ScopeAlert:
    project = get_project_or_404(db, project_id)
    alert = db.scalars(
        select(ScopeAlert).where(
            ScopeAlert.id == alert_id,
            ScopeAlert.project_id == project_id,
        )
    ).first()
    if alert is None:
        raise NotFoundError("ScopeAlert", alert_id)
    alert.is_resolved = payload.is_resolved
    alert.resolution_note = payload.resolution_note
    db.flush()
    refresh_after_human_edit(
        db=db,
        project=project,
        change_summary=f"Alert '{alert.title}' marked {'resolved' if payload.is_resolved else 'open'}.",
        preserve_manual_brief=project.brief_edited_manually,
    )
    db.commit()
    db.refresh(alert)
    return alert
