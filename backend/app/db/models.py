from __future__ import annotations

import uuid
from datetime import date, datetime
from typing import Any, Dict, List, Optional

from sqlalchemy import (
    Boolean,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    JSON,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.dialects.mysql import MEDIUMTEXT
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, utcnow

# Portable large text column: MEDIUMTEXT on MySQL 8.0, standard TEXT on SQLite.
LONG_TEXT = Text().with_variant(MEDIUMTEXT(), "mysql")


def _new_id() -> str:
    return str(uuid.uuid4())


class Project(Base):
    __tablename__ = "projects"
    __table_args__ = (
        Index("ix_projects_draft_status", "draft_status"),
        Index("ix_projects_project_type", "project_type"),
        Index("ix_projects_created_at", "created_at"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_new_id)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    client_name: Mapped[Optional[str]] = mapped_column(String(160), nullable=True)
    project_type: Mapped[str] = mapped_column(String(40), nullable=False, default="website")
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    draft_status: Mapped[str] = mapped_column(String(48), nullable=False, default="draft")
    current_version: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    baseline_version: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    mask_pii_default: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    persist_redacted_only: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    extraction_engine: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    fallback_used: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    readiness_score: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    risk_level: Mapped[str] = mapped_column(String(24), nullable=False, default="high")
    score_breakdown: Mapped[Dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)
    brief_title: Mapped[Optional[str]] = mapped_column(String(240), nullable=True)
    brief_summary: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    brief_markdown: Mapped[Optional[str]] = mapped_column(LONG_TEXT, nullable=True)
    brief_edited_manually: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    budget_amount: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    budget_currency: Mapped[Optional[str]] = mapped_column(String(12), nullable=True)
    target_deadline: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    content_owner: Mapped[Optional[str]] = mapped_column(String(160), nullable=True)
    last_pii_summary: Mapped[Optional[Dict[str, Any]]] = mapped_column(JSON, nullable=True)
    ai_disclosure: Mapped[Optional[Dict[str, Any]]] = mapped_column(JSON, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow
    )

    messages: Mapped[List["SourceMessage"]] = relationship(
        back_populates="project",
        cascade="all, delete-orphan",
        order_by="SourceMessage.sequence_number",
    )
    findings: Mapped[List["RequirementFinding"]] = relationship(
        back_populates="project",
        cascade="all, delete-orphan",
        order_by="RequirementFinding.priority, RequirementFinding.created_at",
    )
    deliverables: Mapped[List["DeliverableItem"]] = relationship(
        back_populates="project",
        cascade="all, delete-orphan",
        order_by="DeliverableItem.sort_order, DeliverableItem.created_at",
    )
    questions: Mapped[List["ClarificationQuestion"]] = relationship(
        back_populates="project",
        cascade="all, delete-orphan",
        order_by="ClarificationQuestion.priority, ClarificationQuestion.sort_order",
    )
    alerts: Mapped[List["ScopeAlert"]] = relationship(
        back_populates="project",
        cascade="all, delete-orphan",
        order_by="ScopeAlert.created_at.desc()",
    )
    versions: Mapped[List["BriefVersion"]] = relationship(
        back_populates="project",
        cascade="all, delete-orphan",
        order_by="BriefVersion.version_number",
    )
    review_profile: Mapped[Optional["ReviewProfile"]] = relationship(
        back_populates="project",
        cascade="all, delete-orphan",
        uselist=False,
    )
    approvals: Mapped[List["ApprovalEvent"]] = relationship(
        back_populates="project",
        cascade="all, delete-orphan",
        order_by="ApprovalEvent.created_at.desc()",
    )


class SourceMessage(Base):
    __tablename__ = "source_messages"
    __table_args__ = (
        UniqueConstraint("project_id", "content_hash", name="uq_source_messages_project_hash"),
        UniqueConstraint("project_id", "idempotency_key", name="uq_source_messages_project_idem"),
        Index("ix_source_messages_project_id", "project_id"),
        Index("ix_source_messages_sequence", "project_id", "sequence_number"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_new_id)
    project_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False
    )
    message_type: Mapped[str] = mapped_column(String(32), nullable=False)
    sequence_number: Mapped[int] = mapped_column(Integer, nullable=False)
    sender_label: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    raw_text: Mapped[str] = mapped_column(LONG_TEXT, nullable=False)
    redacted_text: Mapped[str] = mapped_column(LONG_TEXT, nullable=False)
    content_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    idempotency_key: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)
    pii_summary: Mapped[Dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)
    extraction_engine: Mapped[str] = mapped_column(String(64), nullable=False)
    fallback_used: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    fallback_reason: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    vague_terms_found: Mapped[List[Dict[str, Any]]] = mapped_column(JSON, nullable=False, default=list)
    processing_metadata: Mapped[Dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)

    project: Mapped["Project"] = relationship(back_populates="messages")


class RequirementFinding(Base):
    __tablename__ = "requirement_findings"
    __table_args__ = (
        UniqueConstraint("project_id", "canonical_key", name="uq_findings_project_canonical"),
        Index("ix_findings_project_id", "project_id"),
        Index("ix_findings_status", "status"),
        Index("ix_findings_priority", "priority"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_new_id)
    project_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False
    )
    source_message_id: Mapped[Optional[str]] = mapped_column(
        String(36), ForeignKey("source_messages.id", ondelete="SET NULL"), nullable=True
    )
    canonical_key: Mapped[str] = mapped_column(String(160), nullable=False)
    category: Mapped[str] = mapped_column(String(40), nullable=False)
    title: Mapped[str] = mapped_column(String(240), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(String(24), nullable=False)
    priority: Mapped[str] = mapped_column(String(8), nullable=False)
    phase: Mapped[str] = mapped_column(String(24), nullable=False, default="phase_1")
    is_scope_deferred: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    is_scope_expansion: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    is_gap_detected: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    evidence_quote: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    evidence_char_start: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    evidence_char_end: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    evidence_span_valid: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    evidence_support_valid: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    evidence_verified: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    verification_reason: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    vague_terms: Mapped[List[str]] = mapped_column(JSON, nullable=False, default=list)
    recommended_action: Mapped[str] = mapped_column(String(320), nullable=False)
    origin: Mapped[str] = mapped_column(String(32), nullable=False)
    needs_human_review: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    human_reviewed: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    human_notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    confidence: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    introduced_in_version: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    last_updated_version: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    evidence_history: Mapped[List[Dict[str, Any]]] = mapped_column(JSON, nullable=False, default=list)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow
    )

    project: Mapped["Project"] = relationship(back_populates="findings")


class DeliverableItem(Base):
    __tablename__ = "deliverable_items"
    __table_args__ = (Index("ix_deliverables_project_id", "project_id"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_new_id)
    project_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False
    )
    source_finding_id: Mapped[Optional[str]] = mapped_column(
        String(36), ForeignKey("requirement_findings.id", ondelete="SET NULL"), nullable=True
    )
    title: Mapped[str] = mapped_column(String(240), nullable=False)
    details: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    phase: Mapped[str] = mapped_column(String(24), nullable=False, default="phase_1")
    status: Mapped[str] = mapped_column(String(24), nullable=False, default="pending")
    owner: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    due_date: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    is_confirmed: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    is_custom: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    sort_order: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow
    )

    project: Mapped["Project"] = relationship(back_populates="deliverables")


class ClarificationQuestion(Base):
    __tablename__ = "clarification_questions"
    __table_args__ = (
        Index("ix_questions_project_id", "project_id"),
        Index("ix_questions_status", "status"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_new_id)
    project_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False
    )
    finding_id: Mapped[Optional[str]] = mapped_column(
        String(36), ForeignKey("requirement_findings.id", ondelete="SET NULL"), nullable=True
    )
    canonical_key: Mapped[Optional[str]] = mapped_column(String(160), nullable=True)
    priority: Mapped[str] = mapped_column(String(8), nullable=False)
    category: Mapped[str] = mapped_column(String(40), nullable=False)
    question_text: Mapped[str] = mapped_column(Text, nullable=False)
    rationale: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(String(24), nullable=False, default="open")
    answer_text: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    answered_by_message_id: Mapped[Optional[str]] = mapped_column(
        String(36), ForeignKey("source_messages.id", ondelete="SET NULL"), nullable=True
    )
    sort_order: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow
    )

    project: Mapped["Project"] = relationship(back_populates="questions")


class ScopeAlert(Base):
    __tablename__ = "scope_alerts"
    __table_args__ = (
        Index("ix_alerts_project_id", "project_id"),
        Index("ix_alerts_severity", "severity"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_new_id)
    project_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False
    )
    alert_type: Mapped[str] = mapped_column(String(40), nullable=False)
    severity: Mapped[str] = mapped_column(String(16), nullable=False)
    title: Mapped[str] = mapped_column(String(240), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    impact_summary: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    related_finding_key: Mapped[Optional[str]] = mapped_column(String(160), nullable=True)
    detected_in_version: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    is_resolved: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    resolution_note: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow
    )

    project: Mapped["Project"] = relationship(back_populates="alerts")


class BriefVersion(Base):
    __tablename__ = "brief_versions"
    __table_args__ = (
        UniqueConstraint("project_id", "version_number", name="uq_brief_versions_project_version"),
        Index("ix_brief_versions_project_id", "project_id"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_new_id)
    project_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False
    )
    version_number: Mapped[int] = mapped_column(Integer, nullable=False)
    trigger_type: Mapped[str] = mapped_column(String(32), nullable=False)
    trigger_message_id: Mapped[Optional[str]] = mapped_column(
        String(36), ForeignKey("source_messages.id", ondelete="SET NULL"), nullable=True
    )
    change_summary: Mapped[str] = mapped_column(Text, nullable=False)
    readiness_score: Mapped[int] = mapped_column(Integer, nullable=False)
    risk_level: Mapped[str] = mapped_column(String(24), nullable=False)
    confirmed_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    unclear_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    missing_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    snapshot_data: Mapped[Dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)
    diff_from_previous: Mapped[Optional[Dict[str, Any]]] = mapped_column(JSON, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)

    project: Mapped["Project"] = relationship(back_populates="versions")


class ReviewProfile(Base):
    __tablename__ = "review_profiles"
    __table_args__ = (UniqueConstraint("project_id", name="uq_review_profiles_project"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_new_id)
    project_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False
    )
    profile_name: Mapped[str] = mapped_column(String(64), nullable=False, default="freelancer_standard")
    require_zero_p1_blockers: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    require_deadline_confirmed: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    require_owner_confirmed: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    require_budget_confirmed: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    require_acceptance_criteria: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    require_zero_unverified_findings: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    require_all_high_alerts_resolved: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    min_readiness_score: Mapped[int] = mapped_column(Integer, nullable=False, default=60)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow
    )

    project: Mapped["Project"] = relationship(back_populates="review_profile")


class ApprovalEvent(Base):
    __tablename__ = "approval_events"
    __table_args__ = (Index("ix_approval_events_project_id", "project_id"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_new_id)
    project_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False
    )
    version_number: Mapped[int] = mapped_column(Integer, nullable=False)
    decision: Mapped[str] = mapped_column(String(24), nullable=False)
    approver_name: Mapped[str] = mapped_column(String(160), nullable=False)
    approver_role: Mapped[str] = mapped_column(String(64), nullable=False)
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    blocker_snapshot: Mapped[List[Dict[str, Any]]] = mapped_column(JSON, nullable=False, default=list)
    readiness_score_at_decision: Mapped[int] = mapped_column(Integer, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)

    project: Mapped["Project"] = relationship(back_populates="approvals")
