from __future__ import annotations

from typing import Literal, Optional

from fastapi import APIRouter, Depends, Header, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_db
from app.core.exceptions import BriefReadyError
from app.db.models import Project, UserAccount, UserProjectLink, UserSession
from app.services.auth_service import (
    DEMO_ACCOUNTS,
    create_session,
    ensure_demo_users,
    extract_bearer_token,
    hash_password,
    hash_token,
    resolve_user_from_token,
    serialize_user,
    verify_password,
)

router = APIRouter(prefix="/api/v1/auth", tags=["Auth & Demo Login"])


class RegisterPayload(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    email: str = Field(min_length=5, max_length=200)
    password: str = Field(min_length=6, max_length=128)
    role: Literal["builder", "client"] = "builder"


class LoginPayload(BaseModel):
    email: str = Field(min_length=3, max_length=200)
    password: str = Field(min_length=1, max_length=128)


class DemoLoginPayload(BaseModel):
    role: Literal["builder", "client"] = "builder"


class RoleUpdatePayload(BaseModel):
    role: Literal["builder", "client"]


class ClaimProjectPayload(BaseModel):
    project_id: str = Field(min_length=1, max_length=64)


def _user_saved_projects(db: Session, user: UserAccount) -> list[dict]:
    owned_ids = select(UserProjectLink.project_id).where(UserProjectLink.user_id == user.id)
    stmt = select(Project).where(Project.id.in_(owned_ids)).order_by(Project.updated_at.desc())
    rows = db.scalars(stmt.limit(100)).all()
    return [
        {
            "id": p.id,
            "name": p.name,
            "project_type": p.project_type,
            "draft_status": p.draft_status,
            "readiness_score": int(p.readiness_score or 0),
            "risk_level": p.risk_level,
            "current_version": int(p.current_version or 1),
            "updated_at": p.updated_at.isoformat() if p.updated_at else None,
        }
        for p in rows
    ]


@router.get("/demo-info", summary="Public demo credentials (for zero-friction hackathon evaluation)")
def api_demo_info() -> dict:
    return {
        "guest_access_allowed": True,
        "demo_accounts": [
            {"name": a["name"], "email": a["email"], "password": a["password"], "role": a["role"]}
            for a in DEMO_ACCOUNTS
        ],
    }


@router.post("/register", status_code=status.HTTP_201_CREATED, summary="Create a basic Builder or Client account (no OTP / no T&C)")
def api_register(payload: RegisterPayload, db: Session = Depends(get_db)) -> dict:
    email = payload.email.strip().lower()
    if "@" not in email or "." not in email.split("@")[-1]:
        raise BriefReadyError("Please enter a valid email address.", status_code=422, code="invalid_email")
    existing = db.scalars(select(UserAccount).where(UserAccount.email == email)).first()
    if existing is not None:
        raise BriefReadyError("An account with this email already exists. Please sign in.", status_code=409, code="email_exists")

    user = UserAccount(
        name=payload.name.strip(),
        email=email,
        password_hash=hash_password(payload.password),
        role=payload.role,
        is_demo=False,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    token, expires_at = create_session(db, user)
    saved = _user_saved_projects(db, user)
    return {
        "token": token,
        "expires_at": expires_at.isoformat(),
        "user": serialize_user(user),
        "saved_projects_count": len(saved),
        "saved_projects": saved,
    }


@router.post("/login", summary="Sign in with email and password")
def api_login(payload: LoginPayload, db: Session = Depends(get_db)) -> dict:
    ensure_demo_users(db)
    email = payload.email.strip().lower()
    user = db.scalars(select(UserAccount).where(UserAccount.email == email)).first()
    if user is None or not verify_password(payload.password, user.password_hash):
        raise BriefReadyError("Invalid email or password.", status_code=401, code="invalid_credentials")
    token, expires_at = create_session(db, user)
    saved = _user_saved_projects(db, user)
    return {
        "token": token,
        "expires_at": expires_at.isoformat(),
        "user": serialize_user(user),
        "saved_projects_count": len(saved),
        "saved_projects": saved,
    }


@router.post("/demo", summary="One-click Demo Builder or Demo Client login")
def api_demo_login(payload: DemoLoginPayload, db: Session = Depends(get_db)) -> dict:
    demos = ensure_demo_users(db)
    user = demos[payload.role]
    token, expires_at = create_session(db, user)
    saved = _user_saved_projects(db, user)
    return {
        "token": token,
        "expires_at": expires_at.isoformat(),
        "user": serialize_user(user),
        "saved_projects_count": len(saved),
        "saved_projects": saved,
    }


@router.get("/me", summary="Get currently signed-in user from Bearer token")
def api_me(
    authorization: Optional[str] = Header(default=None),
    db: Session = Depends(get_db),
) -> dict:
    token = extract_bearer_token(authorization)
    user = resolve_user_from_token(db, token)
    if user is None:
        raise BriefReadyError("Not signed in or session expired.", status_code=401, code="unauthorized")
    saved = _user_saved_projects(db, user)
    return {"user": serialize_user(user), "saved_projects_count": len(saved), "saved_projects": saved}


@router.patch("/role", summary="Persist user role (builder = Agency/Team, client = Client)")
def api_update_role(
    payload: RoleUpdatePayload,
    authorization: Optional[str] = Header(default=None),
    db: Session = Depends(get_db),
) -> dict:
    user = resolve_user_from_token(db, extract_bearer_token(authorization))
    if user is None:
        raise BriefReadyError("Sign in required to update account role.", status_code=401, code="unauthorized")
    if user.is_demo:
        # Shared demo accounts keep their fixed role so one visitor cannot flip the other's demo profile.
        return {"user": serialize_user(user), "demo_role_locked": True}
    user.role = payload.role
    db.commit()
    db.refresh(user)
    return {"user": serialize_user(user)}


@router.get("/projects", summary="List saved projects for the signed-in user")
def api_list_user_projects(
    authorization: Optional[str] = Header(default=None),
    db: Session = Depends(get_db),
) -> dict:
    user = resolve_user_from_token(db, extract_bearer_token(authorization))
    if user is None:
        raise BriefReadyError("Sign in required to view saved account projects.", status_code=401, code="unauthorized")
    saved = _user_saved_projects(db, user)
    return {"user": serialize_user(user), "projects": saved}


@router.post("/projects/claim", summary="Attach an existing project to the signed-in user account")
def api_claim_project(
    payload: ClaimProjectPayload,
    authorization: Optional[str] = Header(default=None),
    db: Session = Depends(get_db),
) -> dict:
    user = resolve_user_from_token(db, extract_bearer_token(authorization))
    if user is None:
        raise BriefReadyError("Sign in required to save projects to an account.", status_code=401, code="unauthorized")
    proj = db.scalars(select(Project).where(Project.id == payload.project_id)).first()
    if proj is None:
        raise BriefReadyError("Project not found.", status_code=404, code="not_found")
    link = db.scalars(select(UserProjectLink).where(UserProjectLink.project_id == proj.id)).first()
    if link is None:
        db.add(UserProjectLink(project_id=proj.id, user_id=user.id))
        db.commit()
    elif link.user_id != user.id:
        raise BriefReadyError("This project belongs to another account.", status_code=403, code="forbidden")
    saved = _user_saved_projects(db, user)
    return {"claimed": True, "project_id": proj.id, "projects": saved}


@router.post("/logout", summary="Invalidate the active session token")
def api_logout(
    authorization: Optional[str] = Header(default=None),
    db: Session = Depends(get_db),
) -> dict:
    token = extract_bearer_token(authorization)
    if token:
        th = hash_token(token)
        rec = db.scalars(select(UserSession).where(UserSession.token_hash == th)).first()
        if rec is not None:
            db.delete(rec)
            db.commit()
    return {"logged_out": True}
