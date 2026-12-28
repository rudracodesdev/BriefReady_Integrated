from __future__ import annotations

from enum import Enum


class RequirementStatus(str, Enum):
    CONFIRMED = "confirmed"
    UNCLEAR = "unclear"
    MISSING = "missing"


class PriorityLevel(str, Enum):
    P1 = "P1"
    P2 = "P2"
    P3 = "P3"


class FindingCategory(str, Enum):
    DELIVERABLE = "deliverable"
    FEATURE = "feature"
    DESIGN = "design"
    DEADLINE = "deadline"
    BUDGET = "budget"
    CONTENT_OWNERSHIP = "content_ownership"
    ACCEPTANCE_CRITERIA = "acceptance_criteria"
    HOSTING = "hosting"
    CONSTRAINT = "constraint"
    AUDIENCE = "audience"
    MAINTENANCE = "maintenance"
    SITEMAP = "sitemap"
    INTEGRATION = "integration"
    OTHER = "other"


class ProjectType(str, Enum):
    WEBSITE = "website"
    WEB_APP = "web_app"
    ECOMMERCE = "ecommerce"
    MOBILE_APP = "mobile_app"
    SAAS_MVP = "saas_mvp"
    UI_UX = "ui_ux"
    VIDEO_EDITING = "video_editing"
    CONTENT = "content"
    AI_AUTOMATION = "ai_automation"
    GENERAL = "general"


class DraftStatus(str, Enum):
    DRAFT = "draft"
    PENDING_CLIENT_CLARIFICATION = "pending_client_clarification"
    READY_FOR_REVIEW = "ready_for_review"
    CHANGES_REQUESTED = "changes_requested"
    APPROVED = "approved"
    REJECTED = "rejected"


class RiskLevel(str, Enum):
    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"
    CRITICAL = "critical"


class ScopePhase(str, Enum):
    PHASE_1 = "phase_1"
    PHASE_2 = "phase_2"
    TBD = "tbd"


class MessageType(str, Enum):
    INITIAL_REQUEST = "initial_request"
    CLIENT_REPLY = "client_reply"


class FindingOrigin(str, Enum):
    GEMINI = "gemini"
    RULE_ENGINE = "rule_engine"
    TEMPLATE_GAP = "template_gap"
    HUMAN = "human"


class DeliverableStatus(str, Enum):
    PENDING = "pending"
    IN_PROGRESS = "in_progress"
    DONE = "done"
    BLOCKED = "blocked"
    DEFERRED = "deferred"


class QuestionStatus(str, Enum):
    OPEN = "open"
    ANSWERED = "answered"
    DISMISSED = "dismissed"


class AlertType(str, Enum):
    MISSING_DECISION = "missing_decision"
    SCOPE_EXPANSION = "scope_expansion"
    DEFERRED_SCOPE = "deferred_scope"
    DEADLINE_CONFLICT = "deadline_conflict"
    BUDGET_CONFLICT = "budget_conflict"
    CROSS_FILE_CONFLICT = "cross_file_conflict"
    CONTRADICTION = "contradiction"
    IMPLICIT_DEPENDENCY = "implicit_dependency"
    ICEBERG_FEATURE = "iceberg_feature"
    RED_FLAG = "red_flag"
    UNVERIFIED_EVIDENCE = "unverified_evidence"
    VAGUE_LANGUAGE = "vague_language"


class AlertSeverity(str, Enum):
    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"
    CRITICAL = "critical"


class ApprovalDecision(str, Enum):
    APPROVED = "approved"
    CHANGES_REQUESTED = "changes_requested"
    REJECTED = "rejected"


class ApproverRole(str, Enum):
    CLIENT = "client"
    PROJECT_MANAGER = "project_manager"
    FREELANCER = "freelancer"
    STAKEHOLDER = "stakeholder"
    REVIEWER = "reviewer"


class ReviewProfilePreset(str, Enum):
    FREELANCER_STANDARD = "freelancer_standard"
    AGENCY_STRICT = "agency_strict"
    MVP_FAST_TRACK = "mvp_fast_track"
    CUSTOM = "custom"


class VersionTriggerType(str, Enum):
    INITIAL_ANALYSIS = "initial_analysis"
    CLIENT_REPLY = "client_reply"
    MANUAL_EDIT = "manual_edit"
    REANALYSIS = "reanalysis"
