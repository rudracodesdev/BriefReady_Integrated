from __future__ import annotations

from datetime import date
from typing import Any, Dict, List, Optional, Sequence, Tuple

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.core.enums import (
    DeliverableStatus,
    DraftStatus,
    FindingCategory,
    FindingOrigin,
    MessageType,
    PriorityLevel,
    QuestionStatus,
    RequirementStatus,
    ReviewProfilePreset,
    ScopePhase,
    VersionTriggerType,
)
from app.core.exceptions import ConflictError, NotFoundError
from app.core.transparency import build_ai_disclosure
from app.db.models import (
    BriefVersion,
    ClarificationQuestion,
    DeliverableItem,
    Project,
    RequirementFinding,
    ReviewProfile,
    ScopeAlert,
    SourceMessage,
)
from app.schemas.api import ProjectStatsOut
from app.services.approval_service import PROFILE_PRESETS, evaluate_approval_blockers
from app.services.brief_generator import (
    build_brief_content,
    build_question_spec_for_finding,
    determine_draft_status,
)
from app.services.gemini_client import extract_with_gemini
from app.services.pii_masker import mask_pii, unmask_text
from app.services.rule_engine import (
    CandidateFinding,
    extract_findings_deterministic,
    merge_ai_and_rule_findings,
    normalize_for_hash,
    scan_vague_terms,
)
from app.services.scope_intelligence import (
    build_missing_decision_gaps,
    compute_readiness_score,
    detect_scope_alerts,
)
from app.services.verifier import VerifiedFinding, verify_finding
from app.services.versioning import build_snapshot_data, compute_version_diff


def ensure_review_profile(
    db: Session,
    project: Project,
    preset: str = ReviewProfilePreset.FREELANCER_STANDARD.value,
) -> ReviewProfile:
    if project.review_profile is not None:
        return project.review_profile
    cfg = PROFILE_PRESETS.get(preset, PROFILE_PRESETS[ReviewProfilePreset.FREELANCER_STANDARD.value])
    profile = ReviewProfile(project_id=project.id, profile_name=preset, **cfg)
    db.add(profile)
    db.flush()
    project.review_profile = profile
    return profile


def get_project_or_404(db: Session, project_id: str) -> Project:
    stmt = select(Project).where(Project.id == project_id)
    project = db.scalars(stmt).first()
    if project is None:
        raise NotFoundError("Project", project_id)
    return project


def compute_project_stats(project: Project) -> ProjectStatsOut:
    findings = project.findings or []
    questions = project.questions or []
    alerts = project.alerts or []
    messages = project.messages or []

    vague_terms_count = sum(len(m.vague_terms_found or []) for m in messages)
    return ProjectStatsOut(
        confirmed_count=sum(1 for f in findings if f.status == RequirementStatus.CONFIRMED.value),
        unclear_count=sum(1 for f in findings if f.status == RequirementStatus.UNCLEAR.value),
        missing_count=sum(1 for f in findings if f.status == RequirementStatus.MISSING.value),
        vague_terms_count=vague_terms_count,
        unverified_count=sum(
            1 for f in findings
            if f.needs_human_review and not f.human_reviewed and not f.evidence_verified and not f.is_gap_detected
        ),
        open_p1_blockers=sum(
            1 for f in findings
            if f.priority == PriorityLevel.P1.value and f.status != RequirementStatus.CONFIRMED.value
        ),
        open_questions_count=sum(1 for q in questions if q.status == QuestionStatus.OPEN.value),
        active_alerts_count=sum(1 for a in alerts if not a.is_resolved),
        scope_expansion_alerts=sum(
            1 for a in alerts if not a.is_resolved and a.alert_type == "scope_expansion"
        ),
    )


async def _run_hybrid_extraction(
    *,
    source_text: str,
    project_type: str,
    client_name: Optional[str],
    message_context: str,
    mask_pii_enabled: bool,
    use_ai: bool,
    settings: Settings,
) -> Tuple[List[VerifiedFinding], List[Dict[str, Any]], Dict[str, Any], str, bool, Optional[str], str]:
    known_names = [client_name] if client_name else []
    pii_result = mask_pii(source_text, enabled=mask_pii_enabled, known_names=known_names)
    masked_text = pii_result.masked_text
    vague_hits = scan_vague_terms(source_text)

    gemini_result = await extract_with_gemini(
        masked_text=masked_text,
        project_type=project_type,
        message_context=message_context,
        settings=settings,
        use_ai=use_ai,
    )

    ai_candidates: List[CandidateFinding] = []
    if gemini_result.used_gemini:
        for cand in gemini_result.findings:
            cand.evidence_quote = unmask_text(cand.evidence_quote, pii_result.redaction_map)
            cand.description = unmask_text(cand.description, pii_result.redaction_map) or cand.description
            cand.parsed_content_owner = unmask_text(cand.parsed_content_owner, pii_result.redaction_map)
            ai_candidates.append(cand)
        engine_used = f"gemini:{gemini_result.model_used or settings.gemini_model}"
        merged_candidates = merge_ai_and_rule_findings(ai_candidates, extract_findings_deterministic(source_text))
    elif not use_ai:
        engine_used = "rule_engine_only"
        merged_candidates = extract_findings_deterministic(source_text)
    else:
        engine_used = "rule_engine_fallback"
        merged_candidates = extract_findings_deterministic(source_text)

    verified = [verify_finding(cand, source_text) for cand in merged_candidates]
    return (
        verified,
        vague_hits,
        pii_result.summary(),
        engine_used,
        gemini_result.fallback_used,
        gemini_result.fallback_reason,
        masked_text,
    )


def _sync_deliverables_and_questions(
    *,
    db: Session,
    project: Project,
    findings: Sequence[RequirementFinding],
    trigger_message_id: Optional[str] = None,
) -> None:
    existing_deliverables = {d.source_finding_id: d for d in project.deliverables if d.source_finding_id}
    next_sort = max((d.sort_order for d in project.deliverables), default=-1) + 1

    for f in findings:
        if f.category in {FindingCategory.DELIVERABLE.value, FindingCategory.FEATURE.value, FindingCategory.INTEGRATION.value}:
            existing_d = existing_deliverables.get(f.id)
            is_conf = f.status == RequirementStatus.CONFIRMED.value and f.phase == ScopePhase.PHASE_1.value
            if existing_d is None:
                # Only auto-add confirmed or unclear deliverables/features to checklist.
                deliv = DeliverableItem(
                    project_id=project.id,
                    source_finding_id=f.id,
                    title=f.title,
                    details=f.description,
                    phase=f.phase,
                    status=(
                        DeliverableStatus.DEFERRED.value
                        if f.phase == ScopePhase.PHASE_2.value
                        else DeliverableStatus.PENDING.value
                    ),
                    owner=project.content_owner if f.category == FindingCategory.CONTENT_OWNERSHIP.value else None,
                    due_date=project.target_deadline if is_conf else None,
                    is_confirmed=is_conf,
                    is_custom=False,
                    sort_order=next_sort,
                )
                db.add(deliv)
                next_sort += 1
            elif not existing_d.is_custom:
                existing_d.phase = f.phase
                existing_d.is_confirmed = is_conf
                if f.phase == ScopePhase.PHASE_2.value and existing_d.status == DeliverableStatus.PENDING.value:
                    existing_d.status = DeliverableStatus.DEFERRED.value
                elif f.phase == ScopePhase.PHASE_1.value and existing_d.status == DeliverableStatus.DEFERRED.value:
                    existing_d.status = DeliverableStatus.PENDING.value

    existing_q_by_key = {q.canonical_key: q for q in project.questions if q.canonical_key}
    priority_rank = {"P1": 1, "P2": 2, "P3": 3}
    q_sort = max((q.sort_order for q in project.questions), default=-1) + 1

    for f in findings:
        q = existing_q_by_key.get(f.canonical_key)
        if f.status == RequirementStatus.CONFIRMED.value:
            if q is not None and q.status == QuestionStatus.OPEN.value:
                q.status = QuestionStatus.ANSWERED.value
                q.answer_text = f.evidence_quote or f.description
                q.answered_by_message_id = trigger_message_id
        else:
            if q is None:
                spec = build_question_spec_for_finding(f, project.project_type)
                new_q = ClarificationQuestion(
                    project_id=project.id,
                    finding_id=f.id,
                    canonical_key=f.canonical_key,
                    priority=f.priority,
                    category=f.category,
                    question_text=spec["question_text"],
                    rationale=spec["rationale"],
                    status=QuestionStatus.OPEN.value,
                    sort_order=priority_rank.get(f.priority, 2) * 100 + q_sort,
                )
                db.add(new_q)
                q_sort += 1
            elif q.status == QuestionStatus.OPEN.value:
                q.priority = f.priority
                q.finding_id = f.id


def _refresh_project_state_and_snapshot(
    *,
    db: Session,
    project: Project,
    trigger_type: str,
    trigger_message_id: Optional[str],
    change_summary: str,
    new_alerts: Sequence[Any] = (),
    replace_non_expansion_alerts: bool = False,
    preserve_manual_brief: bool = False,
) -> BriefVersion:
    db.flush()
    db.expire(project, ["findings", "deliverables", "questions", "alerts", "versions"])
    profile = ensure_review_profile(db, project)

    if replace_non_expansion_alerts:
        # Remove old unresolved auto-generated alerts so stale warnings disappear after fixes.
        for existing_alert in list(project.alerts):
            if not existing_alert.is_resolved and existing_alert.alert_type in {
                "missing_decision",
                "deferred_scope",
                "unverified_evidence",
                "deadline_conflict",
                "budget_conflict",
            }:
                db.delete(existing_alert)
        db.flush()
        db.expire(project, ["alerts"])

    existing_alert_sigs = {
        (a.alert_type, a.related_finding_key, a.title)
        for a in project.alerts
        if not a.is_resolved
    }
    for cand in new_alerts:
        sig = (cand.alert_type, cand.related_finding_key, cand.title)
        if sig in existing_alert_sigs:
            continue
        db.add(
            ScopeAlert(
                project_id=project.id,
                alert_type=cand.alert_type,
                severity=cand.severity,
                title=cand.title,
                description=cand.description,
                impact_summary=cand.impact_summary,
                related_finding_key=cand.related_finding_key,
                detected_in_version=project.current_version + 1,
            )
        )
        existing_alert_sigs.add(sig)

    db.flush()
    db.expire(project, ["findings", "deliverables", "questions", "alerts"])

    score, risk, breakdown = compute_readiness_score(
        findings=project.findings,
        alerts=project.alerts,
    )
    project.readiness_score = score
    project.risk_level = risk
    project.score_breakdown = breakdown
    project.current_version += 1

    if not (preserve_manual_brief and project.brief_edited_manually):
        title, summary, md = build_brief_content(
            project_name=project.name,
            project_type=project.project_type,
            client_name=project.client_name,
            version_number=project.current_version,
            readiness_score=score,
            risk_level=risk,
            findings=project.findings,
            questions=project.questions,
            alerts=project.alerts,
            target_deadline=project.target_deadline,
            budget_amount=project.budget_amount,
            budget_currency=project.budget_currency,
            content_owner=project.content_owner,
        )
        project.brief_title = title
        project.brief_summary = summary
        project.brief_markdown = md
        project.brief_edited_manually = False

    blockers = evaluate_approval_blockers(
        profile=profile,
        findings=project.findings,
        alerts=project.alerts,
        readiness_score=score,
    )
    project.draft_status = determine_draft_status(
        current_draft_status=project.draft_status,
        findings=project.findings,
        can_approve=(len(blockers) == 0),
    )

    prev_version = project.versions[-1] if project.versions else None
    snapshot_data = build_snapshot_data(
        findings=project.findings,
        deliverables=project.deliverables,
        questions=project.questions,
        alerts=project.alerts,
        brief_markdown=project.brief_markdown or "",
        score_breakdown=breakdown,
    )
    diff = compute_version_diff(
        prev_version.snapshot_data if prev_version else None,
        snapshot_data,
        from_version=prev_version.version_number if prev_version else None,
        to_version=project.current_version,
    )

    version = BriefVersion(
        project_id=project.id,
        version_number=project.current_version,
        trigger_type=trigger_type,
        trigger_message_id=trigger_message_id,
        change_summary=change_summary or diff["summary"],
        readiness_score=score,
        risk_level=risk,
        confirmed_count=breakdown["counts"]["confirmed"],
        unclear_count=breakdown["counts"]["unclear"],
        missing_count=breakdown["counts"]["missing"],
        snapshot_data=snapshot_data,
        diff_from_previous=diff,
    )
    db.add(version)
    db.flush()
    return version


def _apply_extracted_metadata_to_project(project: Project, verified_items: Sequence[VerifiedFinding]) -> None:
    for item in verified_items:
        if item.status != RequirementStatus.CONFIRMED.value:
            continue
        if item.parsed_deadline is not None and isinstance(item.parsed_deadline, date):
            project.target_deadline = item.parsed_deadline
        if item.parsed_budget_amount is not None:
            project.budget_amount = float(item.parsed_budget_amount)
            project.budget_currency = item.parsed_budget_currency or "USD"
        if item.parsed_content_owner:
            project.content_owner = item.parsed_content_owner


async def process_initial_request(
    *,
    db: Session,
    project: Project,
    request_text: str,
    sender_label: Optional[str],
    mask_pii_enabled: bool,
    use_ai: bool,
    idempotency_key: Optional[str],
    settings: Settings,
) -> SourceMessage:
    content_hash = normalize_for_hash(request_text)
    existing_dup = db.scalars(
        select(SourceMessage).where(
            SourceMessage.project_id == project.id,
            SourceMessage.content_hash == content_hash,
        )
    ).first()
    if existing_dup is not None:
        raise ConflictError(
            "This exact request text has already been analyzed in this project.",
            code="duplicate_message",
            details={"existing_message_id": existing_dup.id},
        )

    (
        verified_items,
        vague_hits,
        pii_summary,
        engine_used,
        fallback_used,
        fallback_reason,
        masked_text,
    ) = await _run_hybrid_extraction(
        source_text=request_text,
        project_type=project.project_type,
        client_name=project.client_name,
        message_context="initial_request",
        mask_pii_enabled=mask_pii_enabled,
        use_ai=use_ai,
        settings=settings,
    )

    stored_raw = masked_text if project.persist_redacted_only else request_text
    next_seq = max((m.sequence_number for m in project.messages), default=0) + 1
    msg = SourceMessage(
        project_id=project.id,
        message_type=MessageType.INITIAL_REQUEST.value,
        sequence_number=next_seq,
        sender_label=sender_label or "Client Initial Request",
        raw_text=stored_raw,
        redacted_text=masked_text,
        content_hash=content_hash,
        idempotency_key=idempotency_key,
        pii_summary=pii_summary,
        extraction_engine=engine_used,
        fallback_used=fallback_used,
        fallback_reason=fallback_reason,
        vague_terms_found=vague_hits,
        processing_metadata={"extracted_count": len(verified_items), "vague_term_count": len(vague_hits)},
    )
    db.add(msg)
    db.flush()

    existing_keys = {f.canonical_key for f in project.findings}
    target_version = project.current_version + 1
    all_keys_after = set(existing_keys) | {item.canonical_key for item in verified_items}
    gap_items = build_missing_decision_gaps(project_type=project.project_type, existing_keys=all_keys_after)

    findings_map = {f.canonical_key: f for f in project.findings}
    for vf in list(verified_items) + gap_items:
        # When persist_redacted_only is true, keep persisted quotes redacted as well.
        persisted_quote = vf.evidence_quote
        if project.persist_redacted_only and persisted_quote and mask_pii_enabled:
            persisted_quote = mask_pii(persisted_quote, enabled=True, known_names=[project.client_name] if project.client_name else []).masked_text

        existing_f = findings_map.get(vf.canonical_key)
        if existing_f is None:
            new_f = RequirementFinding(
                project_id=project.id,
                source_message_id=msg.id if not vf.is_gap_detected else None,
                canonical_key=vf.canonical_key,
                category=vf.category,
                title=vf.title,
                description=vf.description,
                status=vf.status,
                priority=vf.priority,
                phase=vf.phase,
                is_scope_deferred=vf.is_scope_deferred,
                is_scope_expansion=False,
                is_gap_detected=vf.is_gap_detected,
                evidence_quote=persisted_quote,
                evidence_char_start=vf.evidence_char_start,
                evidence_char_end=vf.evidence_char_end,
                evidence_span_valid=vf.evidence_span_valid,
                evidence_support_valid=vf.evidence_support_valid,
                evidence_verified=vf.evidence_verified,
                verification_reason=vf.verification_reason,
                vague_terms=vf.vague_terms,
                recommended_action=vf.recommended_action,
                origin=vf.origin,
                needs_human_review=vf.needs_human_review,
                human_reviewed=False,
                confidence=vf.confidence,
                introduced_in_version=target_version,
                last_updated_version=target_version,
                evidence_history=[
                    {
                        "version": target_version,
                        "message_id": msg.id,
                        "status": vf.status,
                        "quote": persisted_quote,
                    }
                ] if persisted_quote else [],
            )
            db.add(new_f)
            findings_map[vf.canonical_key] = new_f
        elif not vf.is_gap_detected:
            existing_f.source_message_id = msg.id
            existing_f.status = vf.status
            existing_f.description = vf.description
            existing_f.phase = vf.phase
            existing_f.is_scope_deferred = vf.is_scope_deferred
            existing_f.evidence_quote = persisted_quote
            existing_f.evidence_char_start = vf.evidence_char_start
            existing_f.evidence_char_end = vf.evidence_char_end
            existing_f.evidence_span_valid = vf.evidence_span_valid
            existing_f.evidence_support_valid = vf.evidence_support_valid
            existing_f.evidence_verified = vf.evidence_verified
            existing_f.verification_reason = vf.verification_reason
            existing_f.vague_terms = list(dict.fromkeys((existing_f.vague_terms or []) + vf.vague_terms))
            existing_f.needs_human_review = vf.needs_human_review
            existing_f.last_updated_version = target_version

    _apply_extracted_metadata_to_project(project, verified_items)
    project.extraction_engine = engine_used
    project.fallback_used = fallback_used
    project.last_pii_summary = pii_summary
    project.ai_disclosure = build_ai_disclosure(
        engine_used=engine_used,
        fallback_used=fallback_used,
        fallback_reason=fallback_reason,
        pii_masked=mask_pii_enabled,
        gemini_model=settings.gemini_model,
    )

    db.flush()
    db.expire(project, ["findings", "deliverables", "questions"])
    _sync_deliverables_and_questions(
        db=db,
        project=project,
        findings=project.findings,
        trigger_message_id=msg.id,
    )

    alerts = detect_scope_alerts(
        project_type=project.project_type,
        findings=project.findings,
        target_deadline=project.target_deadline,
        budget_amount=project.budget_amount,
        budget_currency=project.budget_currency,
        is_follow_up=False,
    )
    _refresh_project_state_and_snapshot(
        db=db,
        project=project,
        trigger_type=VersionTriggerType.INITIAL_ANALYSIS.value,
        trigger_message_id=msg.id,
        change_summary="Initial client request analyzed and baseline brief generated.",
        new_alerts=alerts,
        replace_non_expansion_alerts=True,
    )
    return msg


async def process_client_reply(
    *,
    db: Session,
    project: Project,
    reply_text: str,
    sender_label: Optional[str],
    mask_pii_enabled: bool,
    use_ai: bool,
    idempotency_key: Optional[str],
    settings: Settings,
) -> Tuple[bool, Optional[str], SourceMessage, Optional[Dict[str, Any]]]:
    """Idempotently process a follow-up client reply and re-audit scope, alerts, and brief version."""
    content_hash = normalize_for_hash(reply_text)

    if idempotency_key:
        existing_idem = db.scalars(
            select(SourceMessage).where(
                SourceMessage.project_id == project.id,
                SourceMessage.idempotency_key == idempotency_key,
            )
        ).first()
        if existing_idem is not None:
            latest_ver = project.versions[-1] if project.versions else None
            return True, "idempotency_key_match", existing_idem, latest_ver.diff_from_previous if latest_ver else None

    existing_hash = db.scalars(
        select(SourceMessage).where(
            SourceMessage.project_id == project.id,
            SourceMessage.content_hash == content_hash,
        )
    ).first()
    if existing_hash is not None:
        latest_ver = project.versions[-1] if project.versions else None
        return True, "duplicate_content_hash", existing_hash, latest_ver.diff_from_previous if latest_ver else None

    (
        verified_items,
        vague_hits,
        pii_summary,
        engine_used,
        fallback_used,
        fallback_reason,
        masked_text,
    ) = await _run_hybrid_extraction(
        source_text=reply_text,
        project_type=project.project_type,
        client_name=project.client_name,
        message_context="client_reply",
        mask_pii_enabled=mask_pii_enabled,
        use_ai=use_ai,
        settings=settings,
    )

    stored_raw = masked_text if project.persist_redacted_only else reply_text
    next_seq = max((m.sequence_number for m in project.messages), default=0) + 1
    msg = SourceMessage(
        project_id=project.id,
        message_type=MessageType.CLIENT_REPLY.value,
        sequence_number=next_seq,
        sender_label=sender_label or "Client Follow-up",
        raw_text=stored_raw,
        redacted_text=masked_text,
        content_hash=content_hash,
        idempotency_key=idempotency_key,
        pii_summary=pii_summary,
        extraction_engine=engine_used,
        fallback_used=fallback_used,
        fallback_reason=fallback_reason,
        vague_terms_found=vague_hits,
        processing_metadata={"extracted_count": len(verified_items), "vague_term_count": len(vague_hits)},
    )
    db.add(msg)
    db.flush()

    target_version = project.current_version + 1
    findings_map = {f.canonical_key: f for f in project.findings}
    newly_confirmed_phase1_keys: List[str] = []
    new_finding_keys: List[str] = []

    for vf in verified_items:
        persisted_quote = vf.evidence_quote
        if project.persist_redacted_only and persisted_quote and mask_pii_enabled:
            persisted_quote = mask_pii(persisted_quote, enabled=True, known_names=[project.client_name] if project.client_name else []).masked_text

        existing_f = findings_map.get(vf.canonical_key)
        if existing_f is None:
            is_expansion = (
                project.current_version >= 1
                and vf.category in {FindingCategory.DELIVERABLE.value, FindingCategory.FEATURE.value, FindingCategory.INTEGRATION.value}
                and vf.status == RequirementStatus.CONFIRMED.value
                and vf.phase == ScopePhase.PHASE_1.value
                and not vf.is_scope_deferred
            )
            new_f = RequirementFinding(
                project_id=project.id,
                source_message_id=msg.id,
                canonical_key=vf.canonical_key,
                category=vf.category,
                title=vf.title,
                description=vf.description,
                status=vf.status,
                priority=vf.priority,
                phase=vf.phase,
                is_scope_deferred=vf.is_scope_deferred,
                is_scope_expansion=is_expansion,
                is_gap_detected=vf.is_gap_detected,
                evidence_quote=persisted_quote,
                evidence_char_start=vf.evidence_char_start,
                evidence_char_end=vf.evidence_char_end,
                evidence_span_valid=vf.evidence_span_valid,
                evidence_support_valid=vf.evidence_support_valid,
                evidence_verified=vf.evidence_verified,
                verification_reason=vf.verification_reason,
                vague_terms=vf.vague_terms,
                recommended_action=vf.recommended_action,
                origin=vf.origin,
                needs_human_review=vf.needs_human_review,
                human_reviewed=False,
                confidence=vf.confidence,
                introduced_in_version=target_version,
                last_updated_version=target_version,
                evidence_history=[
                    {
                        "version": target_version,
                        "message_id": msg.id,
                        "status": vf.status,
                        "quote": persisted_quote,
                    }
                ],
            )
            db.add(new_f)
            findings_map[vf.canonical_key] = new_f
            new_finding_keys.append(vf.canonical_key)
        else:
            prev_status = existing_f.status
            prev_phase = existing_f.phase
            history = list(existing_f.evidence_history or [])
            history.append(
                {
                    "version": target_version,
                    "message_id": msg.id,
                    "from_status": prev_status,
                    "to_status": vf.status,
                    "from_phase": prev_phase,
                    "to_phase": vf.phase,
                    "quote": persisted_quote,
                }
            )
            # Always record every reply in audit evidence_history (even contradictory/unclear replies).
            existing_f.evidence_history = history
            # Upgrade status when reply supplies stronger/verified information or explicit deferral.
            should_update = (
                vf.status == RequirementStatus.CONFIRMED.value
                or prev_status == RequirementStatus.MISSING.value
                or (vf.is_scope_deferred and vf.phase == ScopePhase.PHASE_2.value)
            )
            if should_update:
                existing_f.source_message_id = msg.id
                existing_f.status = vf.status
                existing_f.description = vf.description
                existing_f.phase = vf.phase
                existing_f.is_scope_deferred = vf.is_scope_deferred
                existing_f.is_gap_detected = False
                existing_f.evidence_quote = persisted_quote
                existing_f.evidence_char_start = vf.evidence_char_start
                existing_f.evidence_char_end = vf.evidence_char_end
                existing_f.evidence_span_valid = vf.evidence_span_valid
                existing_f.evidence_support_valid = vf.evidence_support_valid
                existing_f.evidence_verified = vf.evidence_verified
                existing_f.verification_reason = vf.verification_reason
                existing_f.needs_human_review = vf.needs_human_review
                existing_f.confidence = vf.confidence
                existing_f.last_updated_version = target_version
                if vf.status == RequirementStatus.CONFIRMED.value and vf.phase == ScopePhase.PHASE_1.value:
                    existing_f.vague_terms = []
                else:
                    existing_f.vague_terms = list(dict.fromkeys((existing_f.vague_terms or []) + vf.vague_terms))

                if (
                    prev_status != RequirementStatus.CONFIRMED.value
                    and vf.status == RequirementStatus.CONFIRMED.value
                    and vf.phase == ScopePhase.PHASE_1.value
                    and existing_f.category in {FindingCategory.DELIVERABLE.value, FindingCategory.FEATURE.value, FindingCategory.INTEGRATION.value}
                ):
                    existing_f.is_scope_expansion = True
                    newly_confirmed_phase1_keys.append(vf.canonical_key)

    _apply_extracted_metadata_to_project(project, verified_items)
    project.extraction_engine = engine_used
    project.fallback_used = fallback_used
    project.last_pii_summary = pii_summary
    project.ai_disclosure = build_ai_disclosure(
        engine_used=engine_used,
        fallback_used=fallback_used,
        fallback_reason=fallback_reason,
        pii_masked=mask_pii_enabled,
        gemini_model=settings.gemini_model,
    )

    db.flush()
    db.expire(project, ["findings", "deliverables", "questions"])
    _sync_deliverables_and_questions(
        db=db,
        project=project,
        findings=project.findings,
        trigger_message_id=msg.id,
    )

    alerts = detect_scope_alerts(
        project_type=project.project_type,
        findings=project.findings,
        target_deadline=project.target_deadline,
        budget_amount=project.budget_amount,
        budget_currency=project.budget_currency,
        newly_confirmed_phase1_keys=newly_confirmed_phase1_keys,
        new_finding_keys=new_finding_keys,
        is_follow_up=True,
    )
    version = _refresh_project_state_and_snapshot(
        db=db,
        project=project,
        trigger_type=VersionTriggerType.CLIENT_REPLY.value,
        trigger_message_id=msg.id,
        change_summary="",
        new_alerts=alerts,
        replace_non_expansion_alerts=True,
    )
    return False, None, msg, version.diff_from_previous


def refresh_after_human_edit(
    *,
    db: Session,
    project: Project,
    change_summary: str,
    preserve_manual_brief: bool = False,
) -> BriefVersion:
    db.flush()
    db.expire(project, ["findings", "deliverables", "questions", "alerts"])
    _sync_deliverables_and_questions(db=db, project=project, findings=project.findings)
    alerts = detect_scope_alerts(
        project_type=project.project_type,
        findings=project.findings,
        target_deadline=project.target_deadline,
        budget_amount=project.budget_amount,
        budget_currency=project.budget_currency,
        is_follow_up=False,
    )
    return _refresh_project_state_and_snapshot(
        db=db,
        project=project,
        trigger_type=VersionTriggerType.MANUAL_EDIT.value,
        trigger_message_id=None,
        change_summary=change_summary,
        new_alerts=alerts,
        replace_non_expansion_alerts=True,
        preserve_manual_brief=preserve_manual_brief,
    )


async def run_stateless_quick_analysis(
    *,
    request_text: str,
    project_name: str,
    project_type: str,
    client_name: Optional[str],
    mask_pii_enabled: bool,
    use_ai: bool,
    settings: Settings,
) -> Dict[str, Any]:
    """Stateless one-shot analysis endpoint mirroring BriefReady's initial no-CRM scope."""
    (
        verified_items,
        vague_hits,
        pii_summary,
        engine_used,
        fallback_used,
        fallback_reason,
        _masked_text,
    ) = await _run_hybrid_extraction(
        source_text=request_text,
        project_type=project_type,
        client_name=client_name,
        message_context="initial_request",
        mask_pii_enabled=mask_pii_enabled,
        use_ai=use_ai,
        settings=settings,
    )

    all_keys = {v.canonical_key for v in verified_items}
    gaps = build_missing_decision_gaps(project_type=project_type, existing_keys=all_keys)
    all_findings = list(verified_items) + gaps

    target_deadline = next((v.parsed_deadline for v in verified_items if v.parsed_deadline and v.status == RequirementStatus.CONFIRMED.value), None)
    budget_item = next((v for v in verified_items if v.parsed_budget_amount is not None and v.status == RequirementStatus.CONFIRMED.value), None)
    content_owner = next((v.parsed_content_owner for v in verified_items if v.parsed_content_owner and v.status == RequirementStatus.CONFIRMED.value), None)

    alert_cands = detect_scope_alerts(
        project_type=project_type,
        findings=all_findings,
        target_deadline=target_deadline,
        budget_amount=budget_item.parsed_budget_amount if budget_item else None,
        budget_currency=budget_item.parsed_budget_currency if budget_item else None,
        is_follow_up=False,
    )

    # Lightweight adapter objects matching BriefVersion/scorer interfaces
    class _AlertObj:
        def __init__(self, a: Any) -> None:
            self.alert_type = a.alert_type
            self.severity = a.severity
            self.title = a.title
            self.description = a.description
            self.impact_summary = a.impact_summary
            self.related_finding_key = a.related_finding_key
            self.is_resolved = False

    class _QuestionObj:
        def __init__(self, f: VerifiedFinding, spec: Dict[str, str]) -> None:
            self.priority = f.priority
            self.category = f.category
            self.question_text = spec["question_text"]
            self.rationale = spec["rationale"]
            self.status = "open"
            self.canonical_key = f.canonical_key

    alert_objs = [_AlertObj(a) for a in alert_cands]
    q_objs = [
        _QuestionObj(f, build_question_spec_for_finding(f, project_type))
        for f in all_findings
        if f.status != RequirementStatus.CONFIRMED.value
    ]
    q_objs.sort(key=lambda q: {"P1": 1, "P2": 2, "P3": 3}.get(q.priority, 2))

    score, risk, breakdown = compute_readiness_score(findings=all_findings, alerts=alert_objs)
    brief_title, brief_summary, brief_markdown = build_brief_content(
        project_name=project_name,
        project_type=project_type,
        client_name=client_name,
        version_number=1,
        readiness_score=score,
        risk_level=risk,
        findings=all_findings,
        questions=q_objs,
        alerts=alert_objs,
        target_deadline=target_deadline,
        budget_amount=budget_item.parsed_budget_amount if budget_item else None,
        budget_currency=budget_item.parsed_budget_currency if budget_item else None,
        content_owner=content_owner,
    )

    confirmed_deliverables = [
        {"title": f.title, "phase": f.phase, "is_confirmed": f.status == RequirementStatus.CONFIRMED.value and f.phase == ScopePhase.PHASE_1.value}
        for f in all_findings
        if f.category in {FindingCategory.DELIVERABLE.value, FindingCategory.FEATURE.value, FindingCategory.INTEGRATION.value}
    ]

    from app.services.intelligence_v2 import (
        build_mcq_questions,
        build_milestone_draft,
        build_out_of_scope,
        build_testable_dod,
        build_weighted_readiness,
        detect_contradictions_and_dependencies,
        detect_iceberg_features,
        detect_project_domain,
        detect_red_flags,
        extract_timestamp_citations,
    )
    from app.services.verifier import compute_grounding_stats

    grounding_stats = compute_grounding_stats(all_findings)
    weighted_readiness = build_weighted_readiness(all_findings, alert_objs)
    cd = detect_contradictions_and_dependencies(request_text, all_findings)

    return {
        "project_name": project_name,
        "project_type": project_type,
        "detected_domain": detect_project_domain(request_text),
        "draft_status": (
            DraftStatus.PENDING_CLIENT_CLARIFICATION.value
            if any(f.priority == PriorityLevel.P1.value and f.status != RequirementStatus.CONFIRMED.value for f in all_findings)
            else DraftStatus.READY_FOR_REVIEW.value
        ),
        "readiness_score": score,
        "risk_level": risk,
        "score_breakdown": breakdown,
        "weighted_readiness": weighted_readiness,
        "grounding_stats": grounding_stats,
        "iceberg_features": detect_iceberg_features(request_text),
        "red_flags": detect_red_flags(request_text),
        "contradictions": cd["contradictions"],
        "implicit_dependencies": cd["dependencies"],
        "out_of_scope": build_out_of_scope(all_findings),
        "testable_dod": build_testable_dod(all_findings),
        "milestones": build_milestone_draft(all_findings, target_deadline),
        "mcq_questions": build_mcq_questions(all_findings, project_name),
        "timestamp_citations": extract_timestamp_citations(request_text),
        "brief_title": brief_title,
        "brief_summary": brief_summary,
        "brief_markdown": brief_markdown,
        "pii_summary": pii_summary,
        "vague_terms_found": vague_hits,
        "ai_disclosure": build_ai_disclosure(
            engine_used=engine_used,
            fallback_used=fallback_used,
            fallback_reason=fallback_reason,
            pii_masked=mask_pii_enabled,
            gemini_model=settings.gemini_model,
        ),
        "findings": [
            {
                "canonical_key": f.canonical_key,
                "category": f.category,
                "title": f.title,
                "description": f.description,
                "status": f.status,
                "priority": f.priority,
                "phase": f.phase,
                "is_scope_deferred": f.is_scope_deferred,
                "is_gap_detected": f.is_gap_detected,
                "evidence_quote": f.evidence_quote,
                "evidence_char_start": f.evidence_char_start,
                "evidence_char_end": f.evidence_char_end,
                "evidence_span_valid": f.evidence_span_valid,
                "evidence_support_valid": f.evidence_support_valid,
                "evidence_verified": f.evidence_verified,
                "verification_reason": f.verification_reason,
                "vague_terms": f.vague_terms,
                "recommended_action": f.recommended_action,
                "origin": f.origin,
                "needs_human_review": f.needs_human_review,
                "confidence": f.confidence,
            }
            for f in sorted(all_findings, key=lambda x: ({"P1": 1, "P2": 2, "P3": 3}.get(x.priority, 2), x.status))
        ],
        "deliverables_checklist": confirmed_deliverables,
        "clarification_questions": [
            {
                "priority": q.priority,
                "category": q.category,
                "canonical_key": q.canonical_key,
                "question_text": q.question_text,
                "rationale": q.rationale,
            }
            for q in q_objs
        ],
        "alerts": [
            {
                "alert_type": a.alert_type,
                "severity": a.severity,
                "title": a.title,
                "description": a.description,
                "impact_summary": a.impact_summary,
                "related_finding_key": a.related_finding_key,
            }
            for a in alert_objs
        ],
    }
