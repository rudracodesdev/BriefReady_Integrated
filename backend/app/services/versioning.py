from __future__ import annotations

from typing import Any, Dict, List, Optional, Sequence


def build_snapshot_data(
    *,
    findings: Sequence[Any],
    deliverables: Sequence[Any],
    questions: Sequence[Any],
    alerts: Sequence[Any],
    brief_markdown: str,
    score_breakdown: Dict[str, Any],
) -> Dict[str, Any]:
    return {
        "findings": [
            {
                "canonical_key": f.canonical_key,
                "category": f.category,
                "title": f.title,
                "status": f.status,
                "priority": f.priority,
                "phase": f.phase,
                "is_scope_deferred": bool(f.is_scope_deferred),
                "is_scope_expansion": bool(getattr(f, "is_scope_expansion", False)),
                "evidence_quote": f.evidence_quote,
                "evidence_verified": bool(f.evidence_verified),
            }
            for f in findings
        ],
        "deliverables": [
            {
                "id": d.id,
                "title": d.title,
                "phase": d.phase,
                "status": d.status,
                "is_confirmed": bool(d.is_confirmed),
            }
            for d in deliverables
        ],
        "questions": [
            {
                "canonical_key": q.canonical_key,
                "priority": q.priority,
                "status": q.status,
                "question_text": q.question_text,
            }
            for q in questions
        ],
        "alerts": [
            {
                "alert_type": a.alert_type,
                "severity": a.severity,
                "title": a.title,
                "related_finding_key": a.related_finding_key,
                "is_resolved": bool(a.is_resolved),
            }
            for a in alerts
        ],
        "brief_markdown": brief_markdown,
        "score_breakdown": score_breakdown,
    }


def compute_version_diff(
    from_snapshot: Optional[Dict[str, Any]],
    to_snapshot: Dict[str, Any],
    *,
    from_version: Optional[int] = None,
    to_version: int = 1,
) -> Dict[str, Any]:
    """Compute structured diff between two BriefVersion snapshots."""
    if from_snapshot is None:
        return {
            "from_version": None,
            "to_version": to_version,
            "summary": f"Baseline version v{to_version} created.",
            "added_findings": to_snapshot.get("findings", []),
            "removed_findings": [],
            "status_changes": [],
            "phase_changes": [],
            "new_scope_expansions": [],
            "deliverables_added": to_snapshot.get("deliverables", []),
            "questions_resolved": 0,
            "score_delta": None,
        }

    old_f = {item["canonical_key"]: item for item in from_snapshot.get("findings", [])}
    new_f = {item["canonical_key"]: item for item in to_snapshot.get("findings", [])}

    added = [new_f[k] for k in new_f if k not in old_f]
    removed = [old_f[k] for k in old_f if k not in new_f]
    status_changes: List[Dict[str, Any]] = []
    phase_changes: List[Dict[str, Any]] = []

    for key in sorted(set(old_f) & set(new_f)):
        prev_item = old_f[key]
        curr_item = new_f[key]
        if prev_item.get("status") != curr_item.get("status"):
            status_changes.append(
                {
                    "canonical_key": key,
                    "title": curr_item.get("title"),
                    "from_status": prev_item.get("status"),
                    "to_status": curr_item.get("status"),
                    "evidence_quote": curr_item.get("evidence_quote"),
                }
            )
        if prev_item.get("phase") != curr_item.get("phase"):
            phase_changes.append(
                {
                    "canonical_key": key,
                    "title": curr_item.get("title"),
                    "from_phase": prev_item.get("phase"),
                    "to_phase": curr_item.get("phase"),
                }
            )

    new_expansions = [
        item for item in to_snapshot.get("findings", [])
        if item.get("is_scope_expansion") and (
            item["canonical_key"] not in old_f or not old_f[item["canonical_key"]].get("is_scope_expansion")
        )
    ]

    old_d_titles = {d["title"].strip().lower() for d in from_snapshot.get("deliverables", [])}
    deliverables_added = [
        d for d in to_snapshot.get("deliverables", [])
        if d["title"].strip().lower() not in old_d_titles
    ]

    old_open_q = sum(1 for q in from_snapshot.get("questions", []) if q.get("status") == "open")
    new_open_q = sum(1 for q in to_snapshot.get("questions", []) if q.get("status") == "open")

    old_score = (from_snapshot.get("score_breakdown") or {}).get("final_score", 0)
    new_score = (to_snapshot.get("score_breakdown") or {}).get("final_score", 0)

    parts: List[str] = []
    if status_changes:
        parts.append(f"{len(status_changes)} status change(s)")
    if added:
        parts.append(f"{len(added)} new finding(s)")
    if new_expansions:
        parts.append(f"{len(new_expansions)} scope expansion(s)")
    if old_open_q > new_open_q:
        parts.append(f"{old_open_q - new_open_q} question(s) resolved")
    summary = ", ".join(parts) if parts else "Minor updates recorded."

    return {
        "from_version": from_version,
        "to_version": to_version,
        "summary": summary,
        "added_findings": added,
        "removed_findings": removed,
        "status_changes": status_changes,
        "phase_changes": phase_changes,
        "new_scope_expansions": new_expansions,
        "deliverables_added": deliverables_added,
        "questions_resolved": max(0, old_open_q - new_open_q),
        "score_delta": new_score - old_score,
    }
