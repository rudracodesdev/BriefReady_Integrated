from __future__ import annotations

from typing import Any, Dict, List, Sequence

from app.core.enums import (
    AlertSeverity,
    FindingCategory,
    PriorityLevel,
    RequirementStatus,
    ReviewProfilePreset,
)

PROFILE_PRESETS: Dict[str, Dict[str, Any]] = {
    ReviewProfilePreset.FREELANCER_STANDARD.value: {
        "require_zero_p1_blockers": True,
        "require_deadline_confirmed": True,
        "require_owner_confirmed": True,
        "require_budget_confirmed": False,
        "require_acceptance_criteria": False,
        "require_zero_unverified_findings": True,
        "require_all_high_alerts_resolved": False,
        "min_readiness_score": 60,
    },
    ReviewProfilePreset.AGENCY_STRICT.value: {
        "require_zero_p1_blockers": True,
        "require_deadline_confirmed": True,
        "require_owner_confirmed": True,
        "require_budget_confirmed": True,
        "require_acceptance_criteria": True,
        "require_zero_unverified_findings": True,
        "require_all_high_alerts_resolved": True,
        "min_readiness_score": 80,
    },
    ReviewProfilePreset.MVP_FAST_TRACK.value: {
        "require_zero_p1_blockers": True,
        "require_deadline_confirmed": True,
        "require_owner_confirmed": False,
        "require_budget_confirmed": False,
        "require_acceptance_criteria": False,
        "require_zero_unverified_findings": False,
        "require_all_high_alerts_resolved": False,
        "min_readiness_score": 45,
    },
}


def evaluate_approval_blockers(
    *,
    profile: Any,
    findings: Sequence[Any],
    alerts: Sequence[Any],
    readiness_score: int,
) -> List[Dict[str, Any]]:
    """Return all blocking conditions preventing sign-off under the project's review profile."""
    blockers: List[Dict[str, Any]] = []

    if profile.require_zero_p1_blockers:
        for f in findings:
            if f.priority == PriorityLevel.P1.value and f.status != RequirementStatus.CONFIRMED.value:
                blockers.append(
                    {
                        "code": "open_p1_blocker",
                        "severity": "critical",
                        "finding_key": f.canonical_key,
                        "message": f"Open P1 item '{f.title}' is currently '{f.status}'.",
                    }
                )

    def _category_confirmed(cat: str) -> bool:
        return any(f.category == cat and f.status == RequirementStatus.CONFIRMED.value for f in findings)

    if profile.require_deadline_confirmed and not _category_confirmed(FindingCategory.DEADLINE.value):
        if not any(b.get("code") == "open_p1_blocker" and "deadline" in (b.get("finding_key", "") + b.get("message", "")).lower() for b in blockers):
            blockers.append(
                {
                    "code": "deadline_unconfirmed",
                    "severity": "high",
                    "finding_key": "gap:deadline",
                    "message": "Target delivery deadline must be explicitly confirmed before sign-off.",
                }
            )

    if profile.require_owner_confirmed and not _category_confirmed(FindingCategory.CONTENT_OWNERSHIP.value):
        if not any(b.get("code") == "open_p1_blocker" and any(k in (b.get("finding_key", "") + b.get("message", "")).lower() for k in ("owner", "content")) for b in blockers):
            blockers.append(
                {
                    "code": "owner_unconfirmed",
                    "severity": "high",
                    "finding_key": "gap:content_ownership",
                    "message": "Content and asset ownership must be confirmed before sign-off.",
                }
            )

    if profile.require_budget_confirmed and not _category_confirmed(FindingCategory.BUDGET.value):
        blockers.append(
            {
                "code": "budget_unconfirmed",
                "severity": "high",
                "finding_key": "gap:budget",
                "message": "Budget and commercial terms must be confirmed under this review profile.",
            }
        )

    if profile.require_acceptance_criteria and not _category_confirmed(FindingCategory.ACCEPTANCE_CRITERIA.value):
        blockers.append(
            {
                "code": "acceptance_criteria_missing",
                "severity": "medium",
                "finding_key": "gap:acceptance_criteria",
                "message": "Acceptance criteria must be confirmed under this review profile.",
            }
        )

    if profile.require_zero_unverified_findings:
        for f in findings:
            if (
                f.needs_human_review
                and not f.human_reviewed
                and not f.evidence_verified
                and not f.is_gap_detected
            ):
                blockers.append(
                    {
                        "code": "unverified_evidence",
                        "severity": "high",
                        "finding_key": f.canonical_key,
                        "message": f"Finding '{f.title}' has unverified evidence pending human review.",
                    }
                )

    if profile.require_all_high_alerts_resolved:
        for a in alerts:
            if not a.is_resolved and a.severity in {AlertSeverity.HIGH.value, AlertSeverity.CRITICAL.value}:
                blockers.append(
                    {
                        "code": "unresolved_high_alert",
                        "severity": a.severity,
                        "alert_id": getattr(a, "id", None),
                        "message": f"Unresolved {a.severity} alert: {a.title}",
                    }
                )

    if readiness_score < profile.min_readiness_score:
        blockers.append(
            {
                "code": "readiness_score_below_threshold",
                "severity": "high",
                "message": (
                    f"Readiness score {readiness_score}/100 is below required minimum "
                    f"{profile.min_readiness_score}/100."
                ),
            }
        )

    return blockers
