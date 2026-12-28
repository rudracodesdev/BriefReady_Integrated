from __future__ import annotations

from typing import Any, Dict, List, Sequence, Tuple

from app.core.enums import DraftStatus, FindingCategory, PriorityLevel, RequirementStatus, ScopePhase
from app.core.transparency import AI_LIMITATIONS_STATEMENT
from app.data.templates import get_template


def build_brief_content(
    *,
    project_name: str,
    project_type: str,
    client_name: str | None,
    version_number: int,
    readiness_score: int,
    risk_level: str,
    findings: Sequence[Any],
    questions: Sequence[Any],
    alerts: Sequence[Any],
    target_deadline: Any = None,
    budget_amount: float | None = None,
    budget_currency: str | None = None,
    content_owner: str | None = None,
) -> Tuple[str, str, str]:
    """Generate editable project brief strictly separating CONFIRMED details from unresolved items."""
    confirmed_phase1 = [
        f for f in findings
        if f.status == RequirementStatus.CONFIRMED.value and f.phase == ScopePhase.PHASE_1.value
    ]
    deferred_phase2 = [
        f for f in findings
        if f.phase == ScopePhase.PHASE_2.value and f.is_scope_deferred
    ]
    unclear_items = [f for f in findings if f.status == RequirementStatus.UNCLEAR.value]
    missing_items = [f for f in findings if f.status == RequirementStatus.MISSING.value]
    open_questions = [q for q in questions if q.status == "open"]
    active_alerts = [a for a in alerts if not a.is_resolved]

    brief_title = f"{project_name} — Project Brief (v{version_number})"
    summary = (
        f"Confirmed Phase 1 items: {len(confirmed_phase1)} | "
        f"Unclear: {len(unclear_items)} | Missing gaps: {len(missing_items)} | "
        f"Readiness score: {readiness_score}/100 ({risk_level} risk)."
    )

    lines: List[str] = [
        f"# {brief_title}",
        "",
        f"- **Client:** {client_name or 'Unconfirmed'}",
        f"- **Project Type:** {project_type}",
        f"- **Version:** v{version_number}",
        f"- **Readiness Score:** {readiness_score}/100 ({risk_level.upper()} risk)",
        f"- **Target Deadline:** {target_deadline.isoformat() if target_deadline else 'Unconfirmed (see Missing Decisions)'}",
        f"- **Budget:** {f'{budget_currency} {budget_amount:,.2f}' if budget_amount is not None and budget_currency else 'Unconfirmed'}",
        f"- **Content Owner:** {content_owner or 'Unconfirmed'}",
        "",
        "## 1. Confirmed Scope (Evidence-Backed Only)",
    ]

    if confirmed_phase1:
        for f in confirmed_phase1:
            badge = "Verified quote" if f.evidence_verified else ("Human-reviewed" if f.human_reviewed else "Needs review")
            quote_part = f' — _"{f.evidence_quote}"_' if f.evidence_quote else ""
            lines.append(f"- **[{f.priority}] {f.title}:** {f.description}{quote_part} ({badge})")
    else:
        lines.append("- _No confirmed Phase 1 requirements yet. Resolve open clarifications before kickoff._")

    if deferred_phase2:
        lines.extend(["", "## 2. Explicitly Deferred (Phase 2 Backlog)"])
        for f in deferred_phase2:
            lines.append(f"- **{f.title}:** {f.description}")

    lines.extend(["", "## 3. Unclear Items Requiring Clarification"])
    if unclear_items:
        for f in unclear_items:
            vague_str = f" (vague: {', '.join(f.vague_terms)})" if f.vague_terms else ""
            lines.append(f"- **[{f.priority}] {f.title}:** {f.description}{vague_str} -> _{f.recommended_action}_")
    else:
        lines.append("- None open.")

    lines.extend(["", "## 4. Missing Decisions (Detected Gaps)"])
    if missing_items:
        for f in missing_items:
            lines.append(f"- **[{f.priority}] {f.title}:** {f.description} -> _{f.recommended_action}_")
    else:
        lines.append("- All required template decisions addressed.")

    if active_alerts:
        lines.extend(["", "## 5. Active Scope & Risk Alerts"])
        for a in active_alerts:
            lines.append(f"- **[{a.severity.upper()}] {a.title}:** {a.description}")

    if open_questions:
        lines.extend(["", "## 6. Prioritised Client Questions (Ready to Send)"])
        for idx, q in enumerate(open_questions, start=1):
            lines.append(f"{idx}. **[{q.priority}]** {q.question_text}")

    lines.extend(["", "---", f"> {AI_LIMITATIONS_STATEMENT}"])
    return brief_title, summary, "\n".join(lines)


def build_question_spec_for_finding(finding: Any, project_type: str) -> Dict[str, str]:
    """Generate a crisp copy-ready clarification question tied to an unclear or missing finding."""
    template = get_template(project_type)
    for dec in template.expected_decisions:
        if dec.canonical_key == finding.canonical_key:
            return {"question_text": dec.question, "rationale": dec.rationale}

    if finding.category == FindingCategory.DESIGN.value:
        terms = ", ".join(finding.vague_terms) if finding.vague_terms else (finding.evidence_quote or "style")
        return {
            "question_text": (
                f"You described the design as '{terms}'. Could you share 2–3 reference websites "
                "and any brand colors, fonts, or dark/light preferences?"
            ),
            "rationale": "Subjective design words carry different meanings across stakeholders.",
        }
    if finding.category == FindingCategory.DEADLINE.value:
        return {
            "question_text": (
                f"Could you confirm the exact target launch date instead of '{finding.evidence_quote or 'ASAP'}', "
                "along with any key milestone review dates?"
            ),
            "rationale": "Exact calendar dates are needed to schedule deliverables and check feasibility.",
        }
    if finding.category == FindingCategory.BUDGET.value:
        return {
            "question_text": "What is your target numeric budget range (with currency) and preferred payment milestone structure?",
            "rationale": "Qualitative budget terms require numerical ranges prior to estimation.",
        }
    if finding.is_scope_deferred:
        return {
            "question_text": f"Should '{finding.title}' be included in Phase 1 (quoted now) or explicitly deferred to Phase 2?",
            "rationale": "Tentative features frequently trigger mid-project scope creep if left ambiguous.",
        }
    return {
        "question_text": f"Please clarify the exact expectations and acceptance details for '{finding.title}'.",
        "rationale": finding.recommended_action or "Needed to move finding from unclear/missing to confirmed.",
    }


def determine_draft_status(
    *,
    current_draft_status: str,
    findings: Sequence[Any],
    can_approve: bool,
) -> str:
    """Update project draft status conservatively while preserving approved/rejected records until changed."""
    if current_draft_status == DraftStatus.APPROVED.value:
        # Any newly opened P1/unclear items reopen review automatically.
        has_open_p1 = any(
            f.priority == PriorityLevel.P1.value and f.status != RequirementStatus.CONFIRMED.value
            for f in findings
        )
        if not has_open_p1 and can_approve:
            return DraftStatus.APPROVED.value
    if current_draft_status in {DraftStatus.REJECTED.value, DraftStatus.CHANGES_REQUESTED.value} and not can_approve:
        return current_draft_status
    has_unresolved = any(f.status != RequirementStatus.CONFIRMED.value for f in findings)
    if can_approve:
        return DraftStatus.READY_FOR_REVIEW.value
    return DraftStatus.PENDING_CLIENT_CLARIFICATION.value if has_unresolved else DraftStatus.READY_FOR_REVIEW.value
