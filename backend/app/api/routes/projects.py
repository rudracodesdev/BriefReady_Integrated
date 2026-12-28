from __future__ import annotations

from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, Header, Query, status
from fastapi.responses import PlainTextResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_db, require_api_key, require_project_access
from app.core.config import Settings, get_settings
from app.core.exceptions import BriefReadyError, PayloadTooLargeError
from app.db.models import Project, UserProjectLink
from app.services.auth_service import extract_bearer_token, resolve_user_from_token
from app.schemas.api import (
    AnalyzeMessageRequest,
    DeleteResponse,
    ProjectCreateRequest,
    ProjectDetailOut,
    ProjectSummaryOut,
    ProjectUpdateRequest,
    QuickAnalyzeRequest,
)
from app.services.pipeline import (
    compute_project_stats,
    ensure_review_profile,
    get_project_or_404,
    process_initial_request,
    refresh_after_human_edit,
    run_stateless_quick_analysis,
)

router = APIRouter(prefix="/api/v1", tags=["Projects & Analysis"], dependencies=[Depends(require_api_key)])


def serialize_project_detail(project: Project) -> ProjectDetailOut:
    stats = compute_project_stats(project)
    base = ProjectSummaryOut.model_validate(project).model_dump()
    return ProjectDetailOut(
        **base,
        baseline_version=project.baseline_version,
        mask_pii_default=project.mask_pii_default,
        persist_redacted_only=project.persist_redacted_only,
        score_breakdown=project.score_breakdown or {},
        brief_title=project.brief_title,
        brief_summary=project.brief_summary,
        brief_markdown=project.brief_markdown,
        brief_edited_manually=project.brief_edited_manually,
        last_pii_summary=project.last_pii_summary,
        ai_disclosure=project.ai_disclosure,
        stats=stats,
        messages=project.messages,
        findings=project.findings,
        deliverables=project.deliverables,
        questions=project.questions,
        alerts=project.alerts,
        review_profile=project.review_profile,
        approvals=project.approvals,
    )


@router.post("/analyze", summary="Stateless one-shot analysis without creating a workspace")
async def quick_analyze(
    payload: QuickAnalyzeRequest,
    settings: Settings = Depends(get_settings),
) -> Dict[str, Any]:
    if len(payload.request_text) > settings.max_request_chars:
        raise PayloadTooLargeError(
            f"request_text exceeds maximum allowed length of {settings.max_request_chars} characters.",
            limit=settings.max_request_chars,
        )
    return await run_stateless_quick_analysis(
        request_text=payload.request_text,
        project_name=payload.project_name,
        project_type=payload.project_type.value,
        client_name=payload.client_name,
        mask_pii_enabled=payload.mask_pii,
        use_ai=payload.use_ai,
        settings=settings,
    )


@router.post(
    "/projects",
    response_model=ProjectDetailOut,
    status_code=status.HTTP_201_CREATED,
    summary="Create a project workspace and optionally analyze initial client request",
)
async def create_project(
    payload: ProjectCreateRequest,
    authorization: Optional[str] = Header(default=None),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> ProjectDetailOut:
    if payload.request_text and len(payload.request_text) > settings.max_request_chars:
        raise PayloadTooLargeError(
            f"request_text exceeds maximum allowed length of {settings.max_request_chars} characters.",
            limit=settings.max_request_chars,
        )

    project = Project(
        name=payload.name,
        client_name=payload.client_name,
        project_type=payload.project_type.value,
        description=payload.description,
        mask_pii_default=payload.mask_pii,
        persist_redacted_only=payload.persist_redacted_only,
    )
    db.add(project)
    db.flush()
    active_user = resolve_user_from_token(db, extract_bearer_token(authorization))
    if active_user is not None:
        db.add(UserProjectLink(project_id=project.id, user_id=active_user.id))
    ensure_review_profile(db, project, preset=payload.review_profile.value)

    if payload.request_text:
        await process_initial_request(
            db=db,
            project=project,
            request_text=payload.request_text,
            sender_label=payload.sender_label,
            mask_pii_enabled=payload.mask_pii,
            use_ai=payload.use_ai,
            idempotency_key=None,
            settings=settings,
        )

    db.commit()
    db.refresh(project)
    return serialize_project_detail(project)


@router.get("/projects", response_model=List[ProjectSummaryOut], summary="List saved projects for the signed-in profile only")
def list_projects(
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    project_type: Optional[str] = Query(default=None),
    draft_status: Optional[str] = Query(default=None),
    authorization: Optional[str] = Header(default=None),
    db: Session = Depends(get_db),
) -> List[Project]:
    active_user = resolve_user_from_token(db, extract_bearer_token(authorization))
    # Normal / Guest sessions never auto-load previously stored projects.
    if active_user is None:
        return []
    owned_ids = select(UserProjectLink.project_id).where(UserProjectLink.user_id == active_user.id)
    stmt = select(Project).where(Project.id.in_(owned_ids)).order_by(Project.updated_at.desc())
    if project_type:
        stmt = stmt.where(Project.project_type == project_type)
    if draft_status:
        stmt = stmt.where(Project.draft_status == draft_status)
    stmt = stmt.limit(limit).offset(offset)
    return list(db.scalars(stmt).all())


def _ensure_project_access(db: Session, project_id: str, authorization: Optional[str]) -> None:
    """Prevent users/guests from reading or modifying a project linked to another profile."""
    link = db.scalars(select(UserProjectLink).where(UserProjectLink.project_id == project_id)).first()
    if link is None:
        # Unclaimed guest-created project stays reachable by its creator tab via ID.
        return
    user = resolve_user_from_token(db, extract_bearer_token(authorization))
    if user is None or link.user_id != user.id:
        raise BriefReadyError("You do not have access to this profile's project.", status_code=403, code="forbidden")


@router.get("/projects/{project_id}", response_model=ProjectDetailOut, summary="Get complete project brief state")
def get_project(
    project_id: str,
    authorization: Optional[str] = Header(default=None),
    db: Session = Depends(get_db),
) -> ProjectDetailOut:
    _ensure_project_access(db, project_id, authorization)
    project = get_project_or_404(db, project_id)
    return serialize_project_detail(project)


@router.post("/projects/{project_id}/restore", response_model=ProjectDetailOut, summary="Restore a saved project into the workspace")
def restore_project(
    project_id: str,
    authorization: Optional[str] = Header(default=None),
    db: Session = Depends(get_db),
) -> ProjectDetailOut:
    _ensure_project_access(db, project_id, authorization)
    project = get_project_or_404(db, project_id)
    return serialize_project_detail(project)


@router.patch("/projects/{project_id}", response_model=ProjectDetailOut, summary="Edit project metadata or brief markdown")
def update_project(
    project_id: str,
    payload: ProjectUpdateRequest,
    authorization: Optional[str] = Header(default=None),
    db: Session = Depends(get_db),
) -> ProjectDetailOut:
    _ensure_project_access(db, project_id, authorization)
    project = get_project_or_404(db, project_id)
    data = payload.model_dump(exclude_unset=True)
    manual_brief_change = "brief_markdown" in data and data["brief_markdown"] is not None

    for key, value in data.items():
        if key == "project_type" and value is not None:
            setattr(project, key, value.value)
        else:
            setattr(project, key, value)

    if manual_brief_change:
        project.brief_edited_manually = True

    if data:
        refresh_after_human_edit(
            db=db,
            project=project,
            change_summary="Manual project or brief edit saved.",
            preserve_manual_brief=manual_brief_change or project.brief_edited_manually,
        )

    db.commit()
    db.refresh(project)
    return serialize_project_detail(project)


@router.post(
    "/projects/{project_id}/analyze",
    response_model=ProjectDetailOut,
    dependencies=[Depends(require_project_access)],
    summary="Analyze an initial request into an existing project",
)
async def analyze_into_project(
    project_id: str,
    payload: AnalyzeMessageRequest,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> ProjectDetailOut:
    if len(payload.request_text) > settings.max_request_chars:
        raise PayloadTooLargeError(
            f"request_text exceeds maximum allowed length of {settings.max_request_chars} characters.",
            limit=settings.max_request_chars,
        )
    project = get_project_or_404(db, project_id)
    mask_pii_flag = project.mask_pii_default if payload.mask_pii is None else payload.mask_pii
    await process_initial_request(
        db=db,
        project=project,
        request_text=payload.request_text,
        sender_label=payload.sender_label,
        mask_pii_enabled=mask_pii_flag,
        use_ai=payload.use_ai,
        idempotency_key=payload.idempotency_key,
        settings=settings,
    )
    db.commit()
    db.refresh(project)
    return serialize_project_detail(project)


@router.get(
    "/projects/{project_id}/brief/markdown",
    response_class=PlainTextResponse,
    dependencies=[Depends(require_project_access)],
    summary="Export editable brief as Markdown",
)
def export_brief_markdown(project_id: str, db: Session = Depends(get_db)) -> PlainTextResponse:
    project = get_project_or_404(db, project_id)
    return PlainTextResponse(content=project.brief_markdown or "# Empty Project Brief\n", media_type="text/markdown")


@router.get(
    "/projects/{project_id}/questions/copy",
    response_class=PlainTextResponse,
    dependencies=[Depends(require_project_access)],
    summary="Export open prioritised questions ready to copy",
)
def export_copyable_questions(project_id: str, db: Session = Depends(get_db)) -> PlainTextResponse:
    project = get_project_or_404(db, project_id)
    open_qs = [q for q in project.questions if q.status == "open"]
    if not open_qs:
        return PlainTextResponse(content="No open clarification questions.", media_type="text/plain")
    lines = [f"Hi {project.client_name or 'there'},", "", "Before we lock the scope and estimate, could you please confirm the following?"]
    for idx, q in enumerate(open_qs, start=1):
        lines.append(f"{idx}. [{q.priority}] {q.question_text}")
    lines.extend(["", "Thanks!"])
    return PlainTextResponse(content="\n".join(lines), media_type="text/plain")


@router.delete("/projects/{project_id}", response_model=DeleteResponse, summary="Permanently delete a project and all dependent records")
def delete_project(
    project_id: str,
    authorization: Optional[str] = Header(default=None),
    db: Session = Depends(get_db),
) -> DeleteResponse:
    _ensure_project_access(db, project_id, authorization)
    project = get_project_or_404(db, project_id)
    link = db.scalars(select(UserProjectLink).where(UserProjectLink.project_id == project_id)).first()
    if link is not None:
        db.delete(link)
    db.delete(project)
    db.commit()
    return DeleteResponse(deleted=True, resource="project", id=project_id)
