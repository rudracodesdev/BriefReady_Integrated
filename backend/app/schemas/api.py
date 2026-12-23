from __future__ import annotations

import re
from datetime import date, datetime
from typing import Any, Dict, List, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.core.enums import (
    AlertSeverity,
    AlertType,
    ApprovalDecision,
    ApproverRole,
    DeliverableStatus,
    DraftStatus,
    FindingCategory,
    FindingOrigin,
    MessageType,
    PriorityLevel,
    ProjectType,
    QuestionStatus,
    RequirementStatus,
    ReviewProfilePreset,
    RiskLevel,
    ScopePhase,
    VersionTriggerType,
)

_CONTROL_CHARS_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")


def _clean_text(value: str, *, field_name: str, allow_empty: bool = False) -> str:
    cleaned = _CONTROL_CHARS_RE.sub("", value).strip()
    if not allow_empty and not cleaned:
        raise ValueError(f"{field_name} cannot be empty or whitespace only.")
    return cleaned


class ORMModel(BaseModel):
    model_config = ConfigDict(from_attributes=True, populate_by_name=True)


# ---------------------------------------------------------------------------
# Gemini Structured Output Schema (internal strict validation)
# ---------------------------------------------------------------------------
class GeminiFindingItem(BaseModel):
    model_config = ConfigDict(extra="ignore")

    canonical_key: Optional[str] = None
    category: str = "other"
    title: str = Field(min_length=1, max_length=240)
    description: str = Field(default="", max_length=2000)
    status: str = "unclear"
    priority: str = "P2"
    phase: str = "phase_1"
    is_scope_deferred: bool = False
    evidence_quote: Optional[str] = None
    vague_terms: List[str] = Field(default_factory=list)
    recommended_action: str = Field(default="Review and confirm with client", max_length=320)
    confidence: float = Field(default=0.75, ge=0.0, le=1.0)
    parsed_deadline: Optional[str] = None
    parsed_budget_amount: Optional[float] = None
    parsed_budget_currency: Optional[str] = None
    parsed_content_owner: Optional[str] = None

    @field_validator("category")
    @classmethod
    def _coerce_category(cls, v: str) -> str:
        val = (v or "other").strip().lower()
        allowed = {item.value for item in FindingCategory}
        return val if val in allowed else FindingCategory.OTHER.value

    @field_validator("status")
    @classmethod
    def _coerce_status(cls, v: str) -> str:
        val = (v or "unclear").strip().lower()
        allowed = {item.value for item in RequirementStatus}
        return val if val in allowed else RequirementStatus.UNCLEAR.value

    @field_validator("priority")
    @classmethod
    def _coerce_priority(cls, v: str) -> str:
        val = (v or "P2").strip().upper()
        return val if val in {"P1", "P2", "P3"} else "P2"

    @field_validator("phase")
    @classmethod
    def _coerce_phase(cls, v: str) -> str:
        val = (v or "phase_1").strip().lower()
        allowed = {item.value for item in ScopePhase}
        return val if val in allowed else ScopePhase.PHASE_1.value


class GeminiExtractionPayload(BaseModel):
    model_config = ConfigDict(extra="ignore")

    findings: List[GeminiFindingItem] = Field(default_factory=list)


# ---------------------------------------------------------------------------
# Project & Quick Analysis Request Schemas
# ---------------------------------------------------------------------------
class QuickAnalyzeRequest(BaseModel):
    request_text: str = Field(..., min_length=1, max_length=25000)
    project_name: str = Field(default="Untitled Project Brief", min_length=1, max_length=200)
    project_type: ProjectType = ProjectType.WEBSITE
    client_name: Optional[str] = Field(default=None, max_length=160)
    mask_pii: bool = True
    use_ai: bool = True

    @field_validator("request_text")
    @classmethod
    def _validate_request_text(cls, v: str) -> str:
        return _clean_text(v, field_name="request_text")

    @field_validator("project_name")
    @classmethod
    def _validate_project_name(cls, v: str) -> str:
        return _clean_text(v, field_name="project_name")

    @field_validator("client_name")
    @classmethod
    def _validate_client_name(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        cleaned = _CONTROL_CHARS_RE.sub("", v).strip()
        return cleaned or None


class ProjectCreateRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=200)
    client_name: Optional[str] = Field(default=None, max_length=160)
    project_type: ProjectType = ProjectType.WEBSITE
    description: Optional[str] = Field(default=None, max_length=2000)
    request_text: Optional[str] = Field(default=None, max_length=25000)
    sender_label: Optional[str] = Field(default="Client Initial Request", max_length=120)
    mask_pii: bool = True
    persist_redacted_only: bool = False
    use_ai: bool = True
    review_profile: ReviewProfilePreset = ReviewProfilePreset.FREELANCER_STANDARD

    @field_validator("name")
    @classmethod
    def _validate_name(cls, v: str) -> str:
        return _clean_text(v, field_name="name")

    @field_validator("request_text")
    @classmethod
    def _validate_optional_request(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        return _clean_text(v, field_name="request_text")


class ProjectUpdateRequest(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=200)
    client_name: Optional[str] = Field(default=None, max_length=160)
    project_type: Optional[ProjectType] = None
    description: Optional[str] = Field(default=None, max_length=2000)
    mask_pii_default: Optional[bool] = None
    persist_redacted_only: Optional[bool] = None
    brief_title: Optional[str] = Field(default=None, min_length=1, max_length=240)
    brief_summary: Optional[str] = Field(default=None, max_length=4000)
    brief_markdown: Optional[str] = Field(default=None, max_length=50000)
    budget_amount: Optional[float] = Field(default=None, ge=0)
    budget_currency: Optional[str] = Field(default=None, max_length=12)
    target_deadline: Optional[date] = None
    content_owner: Optional[str] = Field(default=None, max_length=160)

    @field_validator("name", "brief_title")
    @classmethod
    def _validate_non_empty_if_set(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        return _clean_text(v, field_name="field")


class AnalyzeMessageRequest(BaseModel):
    request_text: str = Field(..., min_length=1, max_length=25000)
    sender_label: Optional[str] = Field(default="Client Request", max_length=120)
    mask_pii: Optional[bool] = None
    use_ai: bool = True
    idempotency_key: Optional[str] = Field(default=None, max_length=128)

    @field_validator("request_text")
    @classmethod
    def _validate_text(cls, v: str) -> str:
        return _clean_text(v, field_name="request_text")


class ClientReplyRequest(BaseModel):
    reply_text: str = Field(..., min_length=1, max_length=25000)
    sender_label: Optional[str] = Field(default="Client Follow-up", max_length=120)
    mask_pii: Optional[bool] = None
    use_ai: bool = True
    idempotency_key: Optional[str] = Field(default=None, max_length=128)

    @field_validator("reply_text")
    @classmethod
    def _validate_reply(cls, v: str) -> str:
        return _clean_text(v, field_name="reply_text")


# ---------------------------------------------------------------------------
# Finding / Deliverable / Question / Alert Update Schemas
# ---------------------------------------------------------------------------
class FindingUpdateRequest(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=240)
    description: Optional[str] = Field(default=None, max_length=2000)
    status: Optional[RequirementStatus] = None
    priority: Optional[PriorityLevel] = None
    phase: Optional[ScopePhase] = None
    is_scope_deferred: Optional[bool] = None
    recommended_action: Optional[str] = Field(default=None, max_length=320)
    human_reviewed: Optional[bool] = None
    human_notes: Optional[str] = Field(default=None, max_length=2000)
    evidence_quote: Optional[str] = Field(default=None, max_length=2000)

    @model_validator(mode="after")
    def _validate_confirmed_gap_override(self) -> "FindingUpdateRequest":
        if self.status == RequirementStatus.CONFIRMED and self.human_reviewed is None:
            # Explicit status edit to confirmed counts as human review only if noted or quoted.
            pass
        return self


class DeliverableCreateRequest(BaseModel):
    title: str = Field(..., min_length=1, max_length=240)
    details: Optional[str] = Field(default=None, max_length=2000)
    phase: ScopePhase = ScopePhase.PHASE_1
    status: DeliverableStatus = DeliverableStatus.PENDING
    owner: Optional[str] = Field(default=None, max_length=120)
    due_date: Optional[date] = None
    is_confirmed: bool = True

    @field_validator("title")
    @classmethod
    def _clean_title(cls, v: str) -> str:
        return _clean_text(v, field_name="title")


class DeliverableUpdateRequest(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=240)
    details: Optional[str] = Field(default=None, max_length=2000)
    phase: Optional[ScopePhase] = None
    status: Optional[DeliverableStatus] = None
    owner: Optional[str] = Field(default=None, max_length=120)
    due_date: Optional[date] = None
    is_confirmed: Optional[bool] = None
    sort_order: Optional[int] = Field(default=None, ge=0, le=10000)


class QuestionUpdateRequest(BaseModel):
    question_text: Optional[str] = Field(default=None, min_length=1, max_length=2000)
    priority: Optional[PriorityLevel] = None
    status: Optional[QuestionStatus] = None
    answer_text: Optional[str] = Field(default=None, max_length=4000)


class AlertUpdateRequest(BaseModel):
    is_resolved: bool
    resolution_note: Optional[str] = Field(default=None, max_length=2000)


# ---------------------------------------------------------------------------
# Review Profile & Approval Request Schemas
# ---------------------------------------------------------------------------
class ReviewProfileUpdateRequest(BaseModel):
    profile_name: Optional[ReviewProfilePreset] = None
    require_zero_p1_blockers: Optional[bool] = None
    require_deadline_confirmed: Optional[bool] = None
    require_owner_confirmed: Optional[bool] = None
    require_budget_confirmed: Optional[bool] = None
    require_acceptance_criteria: Optional[bool] = None
    require_zero_unverified_findings: Optional[bool] = None
    require_all_high_alerts_resolved: Optional[bool] = None
    min_readiness_score: Optional[int] = Field(default=None, ge=0, le=100)


class ApprovalSubmitRequest(BaseModel):
    decision: ApprovalDecision
    approver_name: str = Field(..., min_length=1, max_length=160)
    approver_role: ApproverRole = ApproverRole.CLIENT
    notes: Optional[str] = Field(default=None, max_length=2000)

    @field_validator("approver_name")
    @classmethod
    def _clean_approver(cls, v: str) -> str:
        return _clean_text(v, field_name="approver_name")


# ---------------------------------------------------------------------------
# Response Schemas
# ---------------------------------------------------------------------------
class SourceMessageOut(ORMModel):
    id: str
    project_id: str
    message_type: MessageType
    sequence_number: int
    sender_label: Optional[str]
    raw_text: str
    content_hash: str
    idempotency_key: Optional[str]
    pii_summary: Dict[str, Any]
    extraction_engine: str
    fallback_used: bool
    fallback_reason: Optional[str]
    vague_terms_found: List[Dict[str, Any]]
    processing_metadata: Dict[str, Any]
    created_at: datetime


class FindingOut(ORMModel):
    id: str
    project_id: str
    source_message_id: Optional[str]
    canonical_key: str
    category: FindingCategory
    title: str
    description: str
    status: RequirementStatus
    priority: PriorityLevel
    phase: ScopePhase
    is_scope_deferred: bool
    is_scope_expansion: bool
    is_gap_detected: bool
    evidence_quote: Optional[str]
    evidence_char_start: Optional[int]
    evidence_char_end: Optional[int]
    evidence_span_valid: bool
    evidence_support_valid: bool
    evidence_verified: bool
    verification_reason: Optional[str]
    vague_terms: List[str]
    recommended_action: str
    origin: FindingOrigin
    needs_human_review: bool
    human_reviewed: bool
    human_notes: Optional[str]
    confidence: float
    introduced_in_version: int
    last_updated_version: int
    evidence_history: List[Dict[str, Any]]
    created_at: datetime
    updated_at: datetime


class DeliverableOut(ORMModel):
    id: str
    project_id: str
    source_finding_id: Optional[str]
    title: str
    details: Optional[str]
    phase: ScopePhase
    status: DeliverableStatus
    owner: Optional[str]
    due_date: Optional[date]
    is_confirmed: bool
    is_custom: bool
    sort_order: int
    created_at: datetime
    updated_at: datetime


class QuestionOut(ORMModel):
    id: str
    project_id: str
    finding_id: Optional[str]
    canonical_key: Optional[str]
    priority: PriorityLevel
    category: FindingCategory
    question_text: str
    rationale: Optional[str]
    status: QuestionStatus
    answer_text: Optional[str]
    answered_by_message_id: Optional[str]
    sort_order: int
    created_at: datetime
    updated_at: datetime


class ScopeAlertOut(ORMModel):
    id: str
    project_id: str
    alert_type: AlertType
    severity: AlertSeverity
    title: str
    description: str
    impact_summary: Optional[str]
    related_finding_key: Optional[str]
    detected_in_version: int
    is_resolved: bool
    resolution_note: Optional[str]
    created_at: datetime
    updated_at: datetime


class BriefVersionOut(ORMModel):
    id: str
    project_id: str
    version_number: int
    trigger_type: VersionTriggerType
    trigger_message_id: Optional[str]
    change_summary: str
    readiness_score: int
    risk_level: RiskLevel
    confirmed_count: int
    unclear_count: int
    missing_count: int
    snapshot_data: Dict[str, Any]
    diff_from_previous: Optional[Dict[str, Any]]
    created_at: datetime


class ReviewProfileOut(ORMModel):
    id: str
    project_id: str
    profile_name: ReviewProfilePreset
    require_zero_p1_blockers: bool
    require_deadline_confirmed: bool
    require_owner_confirmed: bool
    require_budget_confirmed: bool
    require_acceptance_criteria: bool
    require_zero_unverified_findings: bool
    require_all_high_alerts_resolved: bool
    min_readiness_score: int
    updated_at: datetime


class ApprovalEventOut(ORMModel):
    id: str
    project_id: str
    version_number: int
    decision: ApprovalDecision
    approver_name: str
    approver_role: ApproverRole
    notes: Optional[str]
    blocker_snapshot: List[Dict[str, Any]]
    readiness_score_at_decision: int
    created_at: datetime


class ProjectSummaryOut(ORMModel):
    id: str
    name: str
    client_name: Optional[str]
    project_type: ProjectType
    description: Optional[str]
    draft_status: DraftStatus
    current_version: int
    readiness_score: int
    risk_level: RiskLevel
    extraction_engine: Optional[str]
    fallback_used: bool
    target_deadline: Optional[date]
    budget_amount: Optional[float]
    budget_currency: Optional[str]
    content_owner: Optional[str]
    created_at: datetime
    updated_at: datetime


class ProjectStatsOut(BaseModel):
    confirmed_count: int
    unclear_count: int
    missing_count: int
    vague_terms_count: int
    unverified_count: int
    open_p1_blockers: int
    open_questions_count: int
    active_alerts_count: int
    scope_expansion_alerts: int


class ProjectDetailOut(ProjectSummaryOut):
    baseline_version: int
    mask_pii_default: bool
    persist_redacted_only: bool
    score_breakdown: Dict[str, Any]
    brief_title: Optional[str]
    brief_summary: Optional[str]
    brief_markdown: Optional[str]
    brief_edited_manually: bool
    last_pii_summary: Optional[Dict[str, Any]]
    ai_disclosure: Optional[Dict[str, Any]]
    stats: ProjectStatsOut
    messages: List[SourceMessageOut] = Field(default_factory=list)
    findings: List[FindingOut] = Field(default_factory=list)
    deliverables: List[DeliverableOut] = Field(default_factory=list)
    questions: List[QuestionOut] = Field(default_factory=list)
    alerts: List[ScopeAlertOut] = Field(default_factory=list)
    review_profile: Optional[ReviewProfileOut] = None
    approvals: List[ApprovalEventOut] = Field(default_factory=list)


class ReplyProcessResponse(BaseModel):
    duplicate_detected: bool
    idempotency_reason: Optional[str] = None
    message: SourceMessageOut
    version_number: int
    diff_from_previous: Optional[Dict[str, Any]] = None
    project: ProjectDetailOut


class ApprovalCheckOut(BaseModel):
    project_id: str
    version_number: int
    can_approve: bool
    readiness_score: int
    risk_level: RiskLevel
    profile_name: str
    blocker_count: int
    blockers: List[Dict[str, Any]]


class DeleteResponse(BaseModel):
    deleted: bool
    resource: str
    id: str
