from __future__ import annotations

from dataclasses import dataclass
from datetime import date
from typing import Any, Dict, List, Optional, Sequence, Tuple

from app.core.enums import (
    AlertSeverity,
    AlertType,
    FindingCategory,
    FindingOrigin,
    PriorityLevel,
    RequirementStatus,
    RiskLevel,
    ScopePhase,
)
from app.data.templates import get_template
from app.services.verifier import VerifiedFinding


@dataclass
class AlertCandidate:
    alert_type: str
    severity: str
    title: str
    description: str
    impact_summary: str
    related_finding_key: Optional[str] = None


def build_missing_decision_gaps(
    *,
    project_type: str,
    existing_keys: set[str],
) -> List[VerifiedFinding]:
    """Detect unaddressed essential decisions from the project-type template.

    Missing items are explicitly marked as detected gaps (not extracted from text)
    and can never be marked Confirmed automatically.
    """
    template = get_template(project_type)
    gaps: List[VerifiedFinding] = []
    for decision in template.expected_decisions:
        if decision.canonical_key in existing_keys:
            continue
        gaps.append(
            VerifiedFinding(
                canonical_key=decision.canonical_key,
                category=decision.category,
                title=decision.title,
                description=decision.description,
                status=RequirementStatus.MISSING.value,
                priority=decision.priority,
                phase=ScopePhase.PHASE_1.value,
                is_scope_deferred=False,
                is_gap_detected=True,
                evidence_quote=None,
                evidence_char_start=None,
                evidence_char_end=None,
                evidence_span_valid=False,
                evidence_support_valid=False,
                evidence_verified=False,
                verification_reason="Detected as a missing-decision gap via project-type template (not extracted from text).",
                vague_terms=[],
                recommended_action=decision.recommended_action,
                origin=FindingOrigin.TEMPLATE_GAP.value,
                needs_human_review=False,
                confidence=1.0,
            )
        )
    return gaps


def _estimate_required_days(findings: Sequence[Any], project_type: str) -> int:
    template = get_template(project_type)
    days = template.baseline_complexity_days
    extra_features = 0
    heavy_keywords = ("payments", "admin_dashboard", "booking_workflow", "inventory_tracking", "mobile_app", "multi_language", "chat")
    for f in findings:
        status = f.status if hasattr(f, "status") else f.get("status")
        phase = f.phase if hasattr(f, "phase") else f.get("phase")
        category = f.category if hasattr(f, "category") else f.get("category")
        key = f.canonical_key if hasattr(f, "canonical_key") else f.get("canonical_key", "")
        if status == RequirementStatus.CONFIRMED.value and phase == ScopePhase.PHASE_1.value:
            if category == FindingCategory.FEATURE.value:
                extra_features += 1
                if any(hk in key for hk in heavy_keywords):
                    days += 5
                else:
                    days += 2
    return days if extra_features > 0 else max(7, days - 4)


def detect_scope_alerts(
    *,
    project_type: str,
    findings: Sequence[Any],
    target_deadline: Optional[date],
    budget_amount: Optional[float],
    budget_currency: Optional[str],
    newly_confirmed_phase1_keys: Sequence[str] = (),
    new_finding_keys: Sequence[str] = (),
    is_follow_up: bool = False,
    reference_today: Optional[date] = None,
) -> List[AlertCandidate]:
    """Generate deterministic scope-intelligence alerts (expansion, conflicts, gaps)."""
    today = reference_today or date.today()
    alerts: List[AlertCandidate] = []
    by_key = {f.canonical_key: f for f in findings}

    # 1. Missing P1 decision alerts
    for f in findings:
        if f.status == RequirementStatus.MISSING.value and f.priority == PriorityLevel.P1.value:
            alerts.append(
                AlertCandidate(
                    alert_type=AlertType.MISSING_DECISION.value,
                    severity=AlertSeverity.HIGH.value,
                    title=f"Missing P1 decision: {f.title}",
                    description=f.description,
                    impact_summary="Blocks reliable estimation and sign-off until confirmed by the client.",
                    related_finding_key=f.canonical_key,
                )
            )
        elif f.needs_human_review and not f.evidence_verified and not f.is_gap_detected and f.origin != FindingOrigin.HUMAN.value:
            alerts.append(
                AlertCandidate(
                    alert_type=AlertType.UNVERIFIED_EVIDENCE.value,
                    severity=AlertSeverity.MEDIUM.value,
                    title=f"Unverified evidence quote: {f.title}",
                    description=f.verification_reason or "Evidence quote could not be fully verified against source text.",
                    impact_summary="Requires human verification before moving into confirmed brief scope.",
                    related_finding_key=f.canonical_key,
                )
            )

    # 2. Scope expansion alerts (on follow-up replies only)
    if is_follow_up:
        expansion_keys = list(dict.fromkeys(list(newly_confirmed_phase1_keys) + list(new_finding_keys)))
        for key in expansion_keys:
            f = by_key.get(key)
            if not f:
                continue
            if f.category not in {FindingCategory.DELIVERABLE.value, FindingCategory.FEATURE.value, FindingCategory.INTEGRATION.value}:
                continue
            if f.phase == ScopePhase.PHASE_2.value or f.is_scope_deferred:
                continue
            if f.status != RequirementStatus.CONFIRMED.value:
                continue
            alerts.append(
                AlertCandidate(
                    alert_type=AlertType.SCOPE_EXPANSION.value,
                    severity=AlertSeverity.HIGH.value,
                    title=f"Scope expansion detected: {f.title}",
                    description=f"'{f.title}' was added to Phase 1 after the baseline brief was created.",
                    impact_summary="Re-evaluate effort estimate, timeline, and budget before confirming.",
                    related_finding_key=f.canonical_key,
                )
            )

    # 3. Deferred / tentative scope notices
    for f in findings:
        if f.is_scope_deferred and f.status == RequirementStatus.UNCLEAR.value:
            alerts.append(
                AlertCandidate(
                    alert_type=AlertType.DEFERRED_SCOPE.value,
                    severity=AlertSeverity.MEDIUM.value,
                    title=f"Ambiguous phase scope: {f.title}",
                    description=f"Item may belong to Phase 1 or Phase 2 ('{f.evidence_quote or f.title}').",
                    impact_summary="Confirm in-scope vs. Phase 2 deferral to prevent mid-project creep.",
                    related_finding_key=f.canonical_key,
                )
            )

    # 4. Deadline conflict detection
    est_days = _estimate_required_days(findings, project_type)
    if target_deadline is not None:
        days_available = (target_deadline - today).days
        if days_available < 0:
            alerts.append(
                AlertCandidate(
                    alert_type=AlertType.DEADLINE_CONFLICT.value,
                    severity=AlertSeverity.CRITICAL.value,
                    title="Target deadline is in the past",
                    description=f"Confirmed deadline {target_deadline.isoformat()} precedes today ({today.isoformat()}).",
                    impact_summary="Obtain a valid future delivery date immediately.",
                    related_finding_key="gap:deadline",
                )
            )
        elif days_available < max(7, int(est_days * 0.6)):
            alerts.append(
                AlertCandidate(
                    alert_type=AlertType.DEADLINE_CONFLICT.value,
                    severity=AlertSeverity.HIGH.value,
                    title="Compressed delivery deadline vs. confirmed scope",
                    description=(
                        f"Only {days_available} day(s) remain until {target_deadline.isoformat()}, "
                        f"while rule-based baseline effort estimates ~{est_days} days."
                    ),
                    impact_summary="Negotiate phased delivery, additional capacity, or a revised deadline.",
                    related_finding_key="gap:deadline",
                )
            )
        elif is_follow_up and len(newly_confirmed_phase1_keys) + len(new_finding_keys) > 0:
            phase1_expansions = [
                k for k in set(list(newly_confirmed_phase1_keys) + list(new_finding_keys))
                if k in by_key and by_key[k].category in {FindingCategory.FEATURE.value, FindingCategory.DELIVERABLE.value}
                and by_key[k].phase == ScopePhase.PHASE_1.value
            ]
            if phase1_expansions:
                alerts.append(
                    AlertCandidate(
                        alert_type=AlertType.DEADLINE_CONFLICT.value,
                        severity=AlertSeverity.MEDIUM.value,
                        title="Deadline reassessment needed after scope expansion",
                        description=(
                            f"{len(phase1_expansions)} new Phase 1 item(s) added against target deadline "
                            f"{target_deadline.isoformat()}."
                        ),
                        impact_summary="Confirm whether the delivery date or budget adjusts for added scope.",
                        related_finding_key="gap:deadline",
                    )
                )

    # 5. Budget conflict detection (transparent heuristic)
    if budget_amount is not None and budget_currency is not None:
        confirmed_phase1_features = sum(
            1 for f in findings
            if f.status == RequirementStatus.CONFIRMED.value
            and f.phase == ScopePhase.PHASE_1.value
            and f.category in {FindingCategory.FEATURE.value, FindingCategory.DELIVERABLE.value}
        )
        usd_equiv = {
            "USD": budget_amount,
            "EUR": budget_amount * 1.08,
            "GBP": budget_amount * 1.27,
            "INR": budget_amount / 84.0,
        }.get(budget_currency.upper(), budget_amount)
        # Heuristic floor: $400 per confirmed deliverable/feature item.
        estimated_floor_usd = max(500.0, confirmed_phase1_features * 400.0)
        if usd_equiv < estimated_floor_usd * 0.7:
            alerts.append(
                AlertCandidate(
                    alert_type=AlertType.BUDGET_CONFLICT.value,
                    severity=AlertSeverity.HIGH.value,
                    title="Potential budget-vs-scope mismatch",
                    description=(
                        f"Stated budget ({budget_currency} {budget_amount:,.0f}) is below the rough "
                        f"heuristic benchmark for {confirmed_phase1_features} confirmed Phase 1 deliverable(s)/feature(s)."
                    ),
                    impact_summary="Validate effort estimate carefully or narrow Phase 1 scope.",
                    related_finding_key="gap:budget",
                )
            )
        elif is_follow_up and any(
            k.startswith(("feature:", "deliverable:")) and k in by_key and by_key[k].phase == ScopePhase.PHASE_1.value
            for k in list(newly_confirmed_phase1_keys) + list(new_finding_keys)
        ):
            alerts.append(
                AlertCandidate(
                    alert_type=AlertType.BUDGET_CONFLICT.value,
                    severity=AlertSeverity.MEDIUM.value,
                    title="Budget reassessment recommended after scope addition",
                    description="New Phase 1 scope was added without an explicit matching budget revision.",
                    impact_summary="Confirm a change order or revised budget cap before starting added items.",
                    related_finding_key="gap:budget",
                )
            )

    return alerts


def compute_readiness_score(
    *,
    findings: Sequence[Any],
    alerts: Sequence[Any],
) -> Tuple[int, str, Dict[str, Any]]:
    """Transparent, deterministic rule-based readiness score (0..100)."""
    score = 100
    deductions: List[Dict[str, Any]] = []

    missing_p1 = [f for f in findings if f.status == RequirementStatus.MISSING.value and f.priority == PriorityLevel.P1.value]
    missing_other = [f for f in findings if f.status == RequirementStatus.MISSING.value and f.priority != PriorityLevel.P1.value]
    unclear_p1 = [f for f in findings if f.status == RequirementStatus.UNCLEAR.value and f.priority == PriorityLevel.P1.value]
    unclear_other = [f for f in findings if f.status == RequirementStatus.UNCLEAR.value and f.priority != PriorityLevel.P1.value]
    unverified = [
        f for f in findings
        if f.needs_human_review and not f.human_reviewed and not f.evidence_verified and not f.is_gap_detected
    ]
    confirmed = [f for f in findings if f.status == RequirementStatus.CONFIRMED.value]
    active_conflicts = [
        a for a in alerts
        if not a.is_resolved and a.alert_type in {
            AlertType.SCOPE_EXPANSION.value,
            AlertType.DEADLINE_CONFLICT.value,
            AlertType.BUDGET_CONFLICT.value,
        }
    ]

    if missing_p1:
        pts = min(40, len(missing_p1) * 18)
        score -= pts
        deductions.append({"rule": "missing_p1_decisions", "count": len(missing_p1), "points": -pts})
    if missing_other:
        pts = min(24, len(missing_other) * 4)
        score -= pts
        deductions.append({"rule": "missing_p2_p3_decisions", "count": len(missing_other), "points": -pts})
    if unclear_p1:
        pts = min(24, len(unclear_p1) * 10)
        score -= pts
        deductions.append({"rule": "unclear_p1_items", "count": len(unclear_p1), "points": -pts})
    if unclear_other:
        pts = min(15, len(unclear_other) * 5)
        score -= pts
        deductions.append({"rule": "unclear_p2_p3_items", "count": len(unclear_other), "points": -pts})
    if unverified:
        pts = min(20, len(unverified) * 8)
        score -= pts
        deductions.append({"rule": "unverified_evidence_pending_review", "count": len(unverified), "points": -pts})
    if active_conflicts:
        pts = min(20, len(active_conflicts) * 5)
        score -= pts
        deductions.append({"rule": "active_scope_deadline_budget_conflicts", "count": len(active_conflicts), "points": -pts})

    # Bonus up to +10 only for verified confirmed requirements (never exceeds 100).
    verified_confirmed = sum(1 for f in confirmed if f.evidence_verified or f.human_reviewed)
    bonus = min(10, verified_confirmed * 2)
    score = max(0, min(100, score + bonus))

    if score >= 80 and not missing_p1 and not unclear_p1:
        risk = RiskLevel.LOW.value
    elif score >= 60 and not missing_p1:
        risk = RiskLevel.MEDIUM.value
    elif score >= 35:
        risk = RiskLevel.HIGH.value
    else:
        risk = RiskLevel.CRITICAL.value

    breakdown = {
        "formula": "base(100) - penalties + min(10, 2 * verified_confirmed_items)",
        "base_score": 100,
        "verified_confirmed_bonus": bonus,
        "deductions": deductions,
        "final_score": score,
        "risk_level": risk,
        "counts": {
            "confirmed": len(confirmed),
            "unclear": len(unclear_p1) + len(unclear_other),
            "missing": len(missing_p1) + len(missing_other),
            "open_p1_blockers": len(missing_p1) + len(unclear_p1),
            "unverified_pending": len(unverified),
            "active_conflicts": len(active_conflicts),
        },
    }
    return score, risk, breakdown
