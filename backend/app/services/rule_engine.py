from __future__ import annotations

import hashlib
import re
from dataclasses import dataclass, field
from datetime import date, datetime
from typing import Any, Dict, List, Optional, Tuple

from app.core.enums import FindingCategory, FindingOrigin, PriorityLevel, RequirementStatus, ScopePhase
from app.data.vague_terms import HEDGE_MARKERS, VAGUE_TERM_RULES

_MONTH_MAP = {
    "jan": 1, "january": 1,
    "feb": 2, "february": 2,
    "mar": 3, "march": 3,
    "apr": 4, "april": 4,
    "may": 5,
    "jun": 6, "june": 6,
    "jul": 7, "july": 7,
    "aug": 8, "august": 8,
    "sep": 9, "sept": 9, "september": 9,
    "oct": 10, "october": 10,
    "nov": 11, "november": 11,
    "dec": 12, "december": 12,
}

_NUMBER_WORDS = {
    "one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6,
    "seven": 7, "eight": 8, "nine": 9, "ten": 10, "twelve": 12,
}

_CANONICAL_SYNONYMS: Tuple[Tuple[re.Pattern[str], str], ...] = (
    (re.compile(r"\b(?:five|5)[\s\-]?page\s+(?:web\s*)?site\b", re.I), "deliverable:five_page_website"),
    (re.compile(r"\b(?:auth(?:entication)?|sign[\s\-]?in|user\s+login|role[\s\-]?based\s+login|login)\b", re.I), "feature:login"),
    (re.compile(r"\b(?:payment\s+gateway|payments?|stripe|razorpay|paypal|checkout)\b", re.I), "feature:payments"),
    (re.compile(r"\b(?:admin\s+(?:dashboard|panel|portal)|back[\s\-]?office)\b", re.I), "feature:admin_dashboard"),
    (re.compile(r"\b(?:mobile\s+app(?:lication)?|ios\s+app|android\s+app)\b", re.I), "feature:mobile_app"),
    (re.compile(r"\b(?:analytics\s+dashboard|reporting\s+dashboard|analytics)\b", re.I), "feature:analytics"),
    (re.compile(r"\b(?:shopping\s+cart|cart)\b", re.I), "feature:shopping_cart"),
    (re.compile(r"\b(?:product\s+catalog|catalog)\b", re.I), "feature:product_catalog"),
    (re.compile(r"\b(?:inventory(?:\s+tracking|\s+management)?)\b", re.I), "feature:inventory_tracking"),
    (re.compile(r"\b(?:booking(?:\s+workflow|\s+system)?|appointments?)\b", re.I), "feature:booking_workflow"),
    (re.compile(r"\b(?:contact\s+form|lead\s+form|inquiry\s+form)\b", re.I), "feature:contact_form"),
    (re.compile(r"\b(?:blog|cms|content\s+management)\b", re.I), "feature:cms_blog"),
    (re.compile(r"\b(?:search\s+functionality|search\s+bar|search)\b", re.I), "feature:search"),
    (re.compile(r"\b(?:notifications?|email\s+alerts?|push\s+alerts?)\b", re.I), "feature:notifications"),
    (re.compile(r"\b(?:chat|messaging|live\s+support)\b", re.I), "feature:chat"),
    (re.compile(r"\b(?:multi[\s\-]?language|localization|i18n)\b", re.I), "feature:multi_language"),
    (re.compile(r"\b(?:dark\s+mode|theme\s+toggle)\b", re.I), "feature:dark_mode"),
    (re.compile(r"\b(?:deadline|target\s+date|launch\s+date|due\s+date)\b", re.I), "gap:deadline"),
    (re.compile(r"\b(?:content\s+owner(?:ship)?|copy\s+and\s+images|text\s+and\s+images|branding\s+assets|product\s+photos)\b", re.I), "gap:content_ownership"),
    (re.compile(r"\b(?:budget|pricing|cost|commercial\s+terms)\b", re.I), "gap:budget"),
    (re.compile(r"\b(?:acceptance\s+criteria|uat|sign[\s\-]?off|definition\s+of\s+done)\b", re.I), "gap:acceptance_criteria"),
    (re.compile(r"\b(?:hosting|hosted|domain|deployment|aws|vercel|netlify|gcp|azure)\b", re.I), "gap:hosting"),
    (re.compile(r"\b(?:sitemap|page\s+breakdown|navigation)\b", re.I), "gap:sitemap"),
    (re.compile(r"\b(?:target\s+audience|user\s+persona)\b", re.I), "gap:audience"),
    (re.compile(r"\b(?:maintenance|post[\s\-]?launch\s+support|warranty|sla)\b", re.I), "gap:maintenance"),
    (re.compile(r"\b(?:design\s+style|visual\s+style|look\s+and\s+feel|ui\s+style)\b", re.I), "design:design_style"),
)


@dataclass
class CandidateFinding:
    canonical_key: str
    category: str
    title: str
    description: str
    status: str
    priority: str
    phase: str = ScopePhase.PHASE_1.value
    is_scope_deferred: bool = False
    evidence_quote: Optional[str] = None
    vague_terms: List[str] = field(default_factory=list)
    recommended_action: str = "Review and confirm with client"
    origin: str = FindingOrigin.RULE_ENGINE.value
    confidence: float = 0.85
    parsed_deadline: Optional[date] = None
    parsed_budget_amount: Optional[float] = None
    parsed_budget_currency: Optional[str] = None
    parsed_content_owner: Optional[str] = None


def normalize_for_hash(text: str) -> str:
    collapsed = re.sub(r"\s+", " ", text.strip().lower())
    return hashlib.sha256(collapsed.encode("utf-8")).hexdigest()


def slugify(text: str) -> str:
    cleaned = re.sub(r"[^a-z0-9]+", "_", text.strip().lower()).strip("_")
    return cleaned[:100] or "item"


def canonicalize_key(category: str, title: str, quote: Optional[str] = None, provided: Optional[str] = None) -> str:
    combined = f"{title} {quote or ''}".strip()
    for pattern, key in _CANONICAL_SYNONYMS:
        if pattern.search(combined):
            return key
    if provided:
        parts = provided.strip().lower().split(":", 1)
        if len(parts) == 2 and parts[0].strip() and parts[1].strip():
            return f"{slugify(parts[0])}:{slugify(parts[1])}"
        return f"{category}:{slugify(provided)}"
    return f"{category}:{slugify(title)}"


def split_sentences(text: str) -> List[Tuple[str, int, int]]:
    """Split text into sentences preserving exact character offsets."""
    spans: List[Tuple[str, int, int]] = []
    start = 0
    for match in re.finditer(r"[.!?]+(?:\s+|$)|\n+", text):
        end = match.end()
        segment = text[start:end].strip()
        if segment:
            seg_start = text.find(segment, start, end)
            spans.append((segment, seg_start, seg_start + len(segment)))
        start = end
    tail = text[start:].strip()
    if tail:
        seg_start = text.find(tail, start)
        spans.append((tail, seg_start, seg_start + len(tail)))
    return spans


def scan_vague_terms(text: str) -> List[Dict[str, Any]]:
    """Detect subjective, relative, budget-ambiguous, and hedged expressions."""
    hits: List[Dict[str, Any]] = []
    seen_spans: set[Tuple[int, int]] = set()
    for rule in VAGUE_TERM_RULES:
        for match in re.finditer(rule.pattern, text, re.IGNORECASE):
            span = (match.start(), match.end())
            if any(not (span[1] <= s[0] or span[0] >= s[1]) for s in seen_spans):
                continue
            seen_spans.add(span)
            hits.append(
                {
                    "term": match.group(0),
                    "rule_key": rule.term,
                    "category": rule.category,
                    "severity": rule.severity,
                    "is_hedge": rule.is_hedge,
                    "char_start": match.start(),
                    "char_end": match.end(),
                    "suggestion": rule.suggestion,
                }
            )
    hits.sort(key=lambda item: item["char_start"])
    return hits


def parse_explicit_date(text: str) -> Optional[Tuple[date, str]]:
    """Parse explicit calendar dates (ISO, '15 March 2027', 'March 15, 2027', DD/MM/YYYY)."""
    # 1. ISO YYYY-MM-DD
    m = re.search(r"\b(20\d{2})-(0?[1-9]|1[0-2])-(0?[1-9]|[12]\d|3[01])\b", text)
    if m:
        try:
            d = date(int(m.group(1)), int(m.group(2)), int(m.group(3)))
            return d, m.group(0)
        except ValueError:
            pass

    # 2. DD Month YYYY (e.g. '15 March 2027')
    month_alt = "|".join(_MONTH_MAP.keys())
    m = re.search(rf"\b(\d{{1,2}})(?:st|nd|rd|th)?\s+({month_alt})\s+(20\d{{2}})\b", text, re.IGNORECASE)
    if m:
        try:
            d = date(int(m.group(3)), _MONTH_MAP[m.group(2).lower()], int(m.group(1)))
            return d, m.group(0)
        except ValueError:
            pass

    # 3. Month DD, YYYY (e.g. 'March 15, 2027')
    m = re.search(rf"\b({month_alt})\s+(\d{{1,2}})(?:st|nd|rd|th)?,?\s+(20\d{{2}})\b", text, re.IGNORECASE)
    if m:
        try:
            d = date(int(m.group(3)), _MONTH_MAP[m.group(1).lower()], int(m.group(2)))
            return d, m.group(0)
        except ValueError:
            pass

    # 4. DD/MM/YYYY or DD-MM-YYYY
    m = re.search(r"\b(0?[1-9]|[12]\d|3[01])[/-](0?[1-9]|1[0-2])[/-](20\d{2})\b", text)
    if m:
        try:
            d = date(int(m.group(3)), int(m.group(2)), int(m.group(1)))
            return d, m.group(0)
        except ValueError:
            pass

    return None


def parse_explicit_budget(text: str) -> Optional[Tuple[float, str, str]]:
    """Parse explicit budget amounts with currency symbols or ISO codes."""
    currency_patterns = [
        (r"(?:₹|\bINR\b|\bRs\.?\s*)\s*([\d,]+(?:\.\d{1,2})?)\s*(k|K|lakh|lakhs|lac)?\b", "INR"),
        (r"(?:\$|\bUSD\b)\s*([\d,]+(?:\.\d{1,2})?)\s*(k|K)?\b", "USD"),
        (r"(?:€|\bEUR\b)\s*([\d,]+(?:\.\d{1,2})?)\s*(k|K)?\b", "EUR"),
        (r"(?:£|\bGBP\b)\s*([\d,]+(?:\.\d{1,2})?)\s*(k|K)?\b", "GBP"),
    ]
    for pat, code in currency_patterns:
        m = re.search(pat, text)
        if m:
            raw_num = m.group(1).replace(",", "")
            try:
                amount = float(raw_num)
            except ValueError:
                continue
            unit = (m.group(2) or "").lower()
            if unit == "k":
                amount *= 1000.0
            elif unit in {"lakh", "lakhs", "lac"}:
                amount *= 100000.0
            return amount, code, m.group(0).strip()
    return None


def _sentence_has_hedge(sentence: str) -> bool:
    low = sentence.lower()
    return any(marker in low for marker in HEDGE_MARKERS)


def _is_explicit_deferral(sentence: str) -> bool:
    low = sentence.lower()
    return bool(
        re.search(
            r"\b(?:defer|postpone|move|push|skip|exclude)\b[^.!?]{0,60}\b(?:phase\s*2|later|v2|next\s+phase|out\s+of\s+scope)\b",
            low,
        )
        or re.search(r"\bphase\s*2\b", low)
    )


def _is_phase1_override(sentence: str) -> bool:
    low = sentence.lower()
    return bool(re.search(r"\b(?:add|include|confirm|keep|deliver|build)\b", low) and "phase 1" in low)


def _clause_for_match(sentence: str, start: int, end: int) -> str:
    """Return a compact verbatim clause around a match within a sentence."""
    left = max(sentence.rfind(",", 0, start), sentence.rfind(";", 0, start))
    right_candidates = [sentence.find(",", end), sentence.find(";", end)]
    right_candidates = [idx for idx in right_candidates if idx != -1]
    right = min(right_candidates) if right_candidates else len(sentence)
    clause_start = left + 1 if left != -1 else 0
    return sentence[clause_start:right].strip(" .!?,;")


def extract_findings_deterministic(text: str) -> List[CandidateFinding]:
    """Rule-based requirement extractor supporting core BriefReady patterns and fallback."""
    candidates: Dict[str, CandidateFinding] = {}
    sentences = split_sentences(text)
    vague_hits = scan_vague_terms(text)

    def _put(candidate: CandidateFinding) -> None:
        existing = candidates.get(candidate.canonical_key)
        if existing is None:
            candidates[candidate.canonical_key] = candidate
            return
        # Prefer explicit confirmed over unclear on same canonical key unless phase 2 deferral.
        if existing.status == RequirementStatus.UNCLEAR.value and candidate.status == RequirementStatus.CONFIRMED.value:
            candidates[candidate.canonical_key] = candidate
        elif candidate.is_scope_deferred and candidate.phase == ScopePhase.PHASE_2.value:
            candidates[candidate.canonical_key] = candidate

    # 1. Page-count website deliverable (e.g., "five-page website", "5-page site")
    page_re = re.compile(
        r"\b(one|two|three|four|five|six|seven|eight|nine|ten|twelve|\d+)[\s\-]?page\s+(?:web\s*)?(?:site|website)\b",
        re.IGNORECASE,
    )
    for m in page_re.finditer(text):
        raw_count = m.group(1).lower()
        count = _NUMBER_WORDS.get(raw_count, int(raw_count) if raw_count.isdigit() else 5)
        label = f"{m.group(1).capitalize()}-page website"
        canon = "deliverable:five_page_website" if count == 5 else f"deliverable:{count}_page_website"
        _put(
            CandidateFinding(
                canonical_key=canon,
                category=FindingCategory.DELIVERABLE.value,
                title=label,
                description=f"Build a {count}-page website as explicitly requested.",
                status=RequirementStatus.CONFIRMED.value,
                priority=PriorityLevel.P1.value,
                evidence_quote=m.group(0),
                recommended_action="Add to deliverables",
                origin=FindingOrigin.RULE_ENGINE.value,
                confidence=0.95,
            )
        )

    # Generic online store / web app / landing page deliverable if no page-count site matched
    generic_deliverables = (
        (r"\b(?:online\s+store|e[\s\-]?commerce\s+(?:store|site|website|platform))\b", "deliverable:online_store", "Online e-commerce store"),
        (r"\blanding\s+page\b", "deliverable:landing_page", "Landing page"),
        (r"\b(?:scalable\s+)?web\s+(?:app|application|portal)\b", "deliverable:web_application", "Web application"),
    )
    for pat, key, title in generic_deliverables:
        m = re.search(pat, text, re.IGNORECASE)
        if m:
            _put(
                CandidateFinding(
                    canonical_key=key,
                    category=FindingCategory.DELIVERABLE.value,
                    title=title,
                    description=f"Client requested: {m.group(0)}.",
                    status=RequirementStatus.CONFIRMED.value,
                    priority=PriorityLevel.P1.value,
                    evidence_quote=m.group(0),
                    recommended_action="Add to deliverables",
                    origin=FindingOrigin.RULE_ENGINE.value,
                    confidence=0.9,
                )
            )

    # 2. Features extracted sentence-by-sentence to preserve hedge/deferral context accurately.
    feature_patterns = (
        (r"\b(?:role[\s\-]?based\s+login|login\s+functionality|user\s+login|authentication|sign[\s\-]?in|login)\b", "feature:login", "Login functionality", PriorityLevel.P1.value),
        (r"\b(?:razorpay\s+checkout|stripe\s+payments?|paypal\s+payments?|payment\s+gateway|payments?|checkout)\b", "feature:payments", "Payments scope", PriorityLevel.P1.value),
        (r"\b(?:admin\s+dashboard|admin\s+panel|back[\s\-]?office)\b", "feature:admin_dashboard", "Admin dashboard", PriorityLevel.P1.value),
        (r"\b(?:product\s+catalog)\b", "feature:product_catalog", "Product catalog", PriorityLevel.P1.value),
        (r"\b(?:shopping\s+cart|\bcart\b)\b", "feature:shopping_cart", "Shopping cart", PriorityLevel.P1.value),
        (r"\b(?:inventory\s+tracking|inventory\s+management)\b", "feature:inventory_tracking", "Inventory tracking", PriorityLevel.P2.value),
        (r"\b(?:mobile\s+app(?:lication)?|ios\s+app|android\s+app)\b", "feature:mobile_app", "Mobile app", PriorityLevel.P2.value),
        (r"\b(?:analytics\s+dashboard|analytics)\b", "feature:analytics", "Analytics dashboard", PriorityLevel.P2.value),
        (r"\b(?:booking\s+workflow|booking\s+system|appointments?)\b", "feature:booking_workflow", "Booking workflow", PriorityLevel.P1.value),
        (r"\b(?:contact\s+form|inquiry\s+form)\b", "feature:contact_form", "Contact form", PriorityLevel.P2.value),
        (r"\b(?:blog|cms|content\s+management)\b", "feature:cms_blog", "CMS / Blog", PriorityLevel.P2.value),
        (r"\b(?:notifications?|email\s+alerts?)\b", "feature:notifications", "Notifications", PriorityLevel.P2.value),
        (r"\b(?:dark\s+mode)\b", "feature:dark_mode", "Dark mode", PriorityLevel.P3.value),
        (r"\b(?:multi[\s\-]?language|localization)\b", "feature:multi_language", "Multi-language support", PriorityLevel.P2.value),
        (r"\b(?:live\s+chat|chat\s+support)\b", "feature:chat", "Chat / Messaging", PriorityLevel.P2.value),
        (r"\b(?:search\s+functionality|search\s+feature)\b", "feature:search", "Search functionality", PriorityLevel.P2.value),
    )

    for sentence, _s_start, _s_end in sentences:
        sent_low = sentence.lower()
        sent_is_deferred_cmd = _is_explicit_deferral(sentence)
        sent_is_hedged = _sentence_has_hedge(sentence) and not sent_is_deferred_cmd

        for pat, canon, title, priority in feature_patterns:
            match = re.search(pat, sentence, re.IGNORECASE)
            if not match:
                continue

            # Determine scope/status at the clause level so "Defer mobile app to Phase 2,
            # but include admin dashboard in Phase 1" handles BOTH clauses accurately!
            clause = _clause_for_match(sentence, match.start(), match.end())
            clause_low = clause.lower()
            clause_deferred = bool(
                re.search(r"\b(?:defer|postpone|move|push|skip|exclude|later|phase\s*2|v2)\b", clause_low)
            )
            clause_phase1_add = bool(
                re.search(r"\b(?:add|include|build|keep|confirm|need|with)\b", clause_low)
                and not re.search(r"\b(?:defer|postpone|skip|exclude|maybe|might|may)\b", clause_low)
            )
            clause_hedged = _sentence_has_hedge(clause)

            if clause_deferred and not _is_phase1_override(clause):
                # Distinguish explicit deferral ("Defer X to Phase 2") vs tentative ("may add X later")
                is_explicit_defer = bool(
                    re.search(r"\b(?:defer|postpone|move|push|skip|exclude)\b", clause_low)
                    and "may " not in clause_low
                    and "might " not in clause_low
                    and "maybe" not in clause_low
                )
                quote_text = clause if len(clause) <= 140 else match.group(0)
                if is_explicit_defer:
                    _put(
                        CandidateFinding(
                            canonical_key=canon,
                            category=FindingCategory.FEATURE.value,
                            title=title,
                            description=f"Explicitly deferred to Phase 2: {quote_text}",
                            status=RequirementStatus.CONFIRMED.value,
                            priority=PriorityLevel.P3.value,
                            phase=ScopePhase.PHASE_2.value,
                            is_scope_deferred=True,
                            evidence_quote=quote_text,
                            recommended_action="Track in Phase 2 backlog (excluded from Phase 1)",
                            origin=FindingOrigin.RULE_ENGINE.value,
                            confidence=0.9,
                        )
                    )
                else:
                    # e.g., "We may add payments later" -> capture concise phrase
                    m_hedge = re.search(
                        rf"\b(?:may|might|maybe|possibly)\s+(?:add|include|need)?\s*[^.!?]{{0,45}}{re.escape(match.group(0))}[^.!?]{{0,20}}",
                        sentence,
                        re.IGNORECASE,
                    )
                    q = m_hedge.group(0).strip(" .!?,;") if m_hedge else quote_text
                    matched_vague = [v["term"] for v in vague_hits if v["term"].lower() in q.lower()]
                    _put(
                        CandidateFinding(
                            canonical_key=canon,
                            category=FindingCategory.FEATURE.value,
                            title=title,
                            description=f"Mentioned tentatively without Phase 1 commitment: '{q}'.",
                            status=RequirementStatus.UNCLEAR.value,
                            priority=priority,
                            phase=ScopePhase.TBD.value,
                            is_scope_deferred=True,
                            evidence_quote=q,
                            vague_terms=matched_vague or ["may add later"],
                            recommended_action="Confirm phase 1 vs. later",
                            origin=FindingOrigin.RULE_ENGINE.value,
                            confidence=0.88,
                        )
                    )
            elif clause_hedged or (sent_is_hedged and not clause_phase1_add):
                quote_text = clause if len(clause) <= 140 else match.group(0)
                matched_vague = [v["term"] for v in vague_hits if v["term"].lower() in quote_text.lower()]
                _put(
                    CandidateFinding(
                        canonical_key=canon,
                        category=FindingCategory.FEATURE.value,
                        title=title,
                        description=f"Tentative feature requiring confirmation: '{quote_text}'.",
                        status=RequirementStatus.UNCLEAR.value,
                        priority=priority,
                        phase=ScopePhase.TBD.value,
                        is_scope_deferred=True,
                        evidence_quote=quote_text,
                        vague_terms=matched_vague or ["tentative"],
                        recommended_action="Confirm phase 1 vs. later",
                        origin=FindingOrigin.RULE_ENGINE.value,
                        confidence=0.85,
                    )
                )
            else:
                _put(
                    CandidateFinding(
                        canonical_key=canon,
                        category=FindingCategory.FEATURE.value,
                        title=title,
                        description=f"Explicitly requested feature: {match.group(0)}.",
                        status=RequirementStatus.CONFIRMED.value,
                        priority=priority,
                        phase=ScopePhase.PHASE_1.value,
                        is_scope_deferred=False,
                        evidence_quote=match.group(0),
                        recommended_action="Add to confirmed features",
                        origin=FindingOrigin.RULE_ENGINE.value,
                        confidence=0.92,
                    )
                )

    # 3. Design style / subjective UX language
    design_terms = [h for h in vague_hits if h["category"] in {"design", "ux"}]
    if design_terms:
        primary = design_terms[0]
        terms_list = list(dict.fromkeys(h["term"] for h in design_terms))
        _put(
            CandidateFinding(
                canonical_key="design:design_style",
                category=FindingCategory.DESIGN.value,
                title="Design style",
                description=(
                    f"Subjective design term(s) detected ({', '.join(terms_list)}) without concrete references or brand guidelines."
                ),
                status=RequirementStatus.UNCLEAR.value,
                priority=PriorityLevel.P2.value,
                evidence_quote=primary["term"],
                vague_terms=terms_list,
                recommended_action="Ask for style references",
                origin=FindingOrigin.RULE_ENGINE.value,
                confidence=0.92,
            )
        )

    # 4. Explicit deadline vs relative timeline
    parsed_date = parse_explicit_date(text)
    deadline_vague = [h for h in vague_hits if h["category"] == "deadline"]
    if parsed_date is not None:
        d_val, d_phrase = parsed_date
        # Pick enclosing sentence snippet for crisp evidence quote.
        quote = d_phrase
        for sent, _, _ in sentences:
            if d_phrase.lower() in sent.lower():
                quote = sent.strip(" .") if len(sent) <= 120 else d_phrase
                break
        _put(
            CandidateFinding(
                canonical_key="gap:deadline",
                category=FindingCategory.DEADLINE.value,
                title="Target delivery deadline",
                description=f"Explicit target deadline confirmed: {d_val.isoformat()}.",
                status=RequirementStatus.CONFIRMED.value,
                priority=PriorityLevel.P1.value,
                evidence_quote=quote,
                recommended_action="Lock milestone schedule against target date",
                origin=FindingOrigin.RULE_ENGINE.value,
                confidence=0.96,
                parsed_deadline=d_val,
            )
        )
    elif deadline_vague:
        rel_terms = list(dict.fromkeys(h["term"] for h in deadline_vague))
        _put(
            CandidateFinding(
                canonical_key="gap:deadline",
                category=FindingCategory.DEADLINE.value,
                title="Target delivery deadline",
                description=f"No exact date provided; relative timeline term(s) used: {', '.join(rel_terms)}.",
                status=RequirementStatus.MISSING.value,
                priority=PriorityLevel.P1.value,
                evidence_quote=deadline_vague[0]["term"],
                vague_terms=rel_terms,
                recommended_action="Ask for target date",
                origin=FindingOrigin.RULE_ENGINE.value,
                confidence=0.93,
            )
        )

    # 5. Content ownership
    owner_match = re.search(
        r"\b(client|our\s+team|we|internal\s+team|your\s+team|agency|freelancer)\s+will\s+"
        r"(?:provide|supply|deliver|own|prepare)\s+([^.!?\n]{3,70})",
        text,
        re.IGNORECASE,
    )
    if owner_match and re.search(
        r"\b(?:copy|content|text|images?|photos?|assets?|logos?|brand(?:ing)?|media|articles?|videos?|designs?|mockups?|scripts?|data)\b",
        owner_match.group(2),
        re.IGNORECASE,
    ):
        owner_actor = owner_match.group(1).strip().title()
        quote = owner_match.group(0).strip(" .")
        _put(
            CandidateFinding(
                canonical_key="gap:content_ownership",
                category=FindingCategory.CONTENT_OWNERSHIP.value,
                title="Content & asset ownership",
                description=f"Content/asset ownership stated: {quote}.",
                status=RequirementStatus.CONFIRMED.value,
                priority=PriorityLevel.P1.value,
                evidence_quote=quote,
                recommended_action="Track content handoff date in project schedule",
                origin=FindingOrigin.RULE_ENGINE.value,
                confidence=0.92,
                parsed_content_owner=owner_actor,
            )
        )

    # 6. Budget
    parsed_budget = parse_explicit_budget(text)
    budget_vague = [h for h in vague_hits if h["category"] == "budget"]
    if parsed_budget is not None:
        amt, curr, raw_b = parsed_budget
        quote = raw_b
        for sent, _, _ in sentences:
            if raw_b in sent:
                quote = sent.strip(" .") if len(sent) <= 120 else raw_b
                break
        _put(
            CandidateFinding(
                canonical_key="gap:budget",
                category=FindingCategory.BUDGET.value,
                title="Budget & commercial terms",
                description=f"Explicit budget stated: {curr} {amt:,.2f}.",
                status=RequirementStatus.CONFIRMED.value,
                priority=PriorityLevel.P2.value,
                evidence_quote=quote,
                recommended_action="Align scope estimate and billing milestones to budget",
                origin=FindingOrigin.RULE_ENGINE.value,
                confidence=0.94,
                parsed_budget_amount=amt,
                parsed_budget_currency=curr,
            )
        )
    elif budget_vague:
        b_terms = list(dict.fromkeys(h["term"] for h in budget_vague))
        _put(
            CandidateFinding(
                canonical_key="gap:budget",
                category=FindingCategory.BUDGET.value,
                title="Budget & commercial terms",
                description=f"Budget phrased ambiguously ({', '.join(b_terms)}) without numeric range.",
                status=RequirementStatus.UNCLEAR.value,
                priority=PriorityLevel.P2.value,
                evidence_quote=budget_vague[0]["term"],
                vague_terms=b_terms,
                recommended_action="Confirm numeric budget range",
                origin=FindingOrigin.RULE_ENGINE.value,
                confidence=0.9,
            )
        )

    # 7. Acceptance criteria & Hosting
    acc_match = re.search(
        r"\bacceptance\s+criteria\s*[:\-]?\s*([^.!?\n]{5,140})", text, re.IGNORECASE
    )
    if acc_match:
        _put(
            CandidateFinding(
                canonical_key="gap:acceptance_criteria",
                category=FindingCategory.ACCEPTANCE_CRITERIA.value,
                title="Acceptance criteria & sign-off",
                description=f"Acceptance criteria defined: {acc_match.group(0).strip()}.",
                status=RequirementStatus.CONFIRMED.value,
                priority=PriorityLevel.P2.value,
                evidence_quote=acc_match.group(0).strip(" ."),
                recommended_action="Attach criteria to QA checklist",
                origin=FindingOrigin.RULE_ENGINE.value,
                confidence=0.9,
            )
        )

    host_match = re.search(
        r"\b(?:hosted\s+on|deploy(?:ed)?\s+(?:on|to)|hosting\s+on)\s+([A-Za-z0-9.\-]+(?:\s+(?:Cloud|Pages|App\s+Service|Server|VPS))?)",
        text,
        re.IGNORECASE,
    )
    if host_match:
        _put(
            CandidateFinding(
                canonical_key="gap:hosting",
                category=FindingCategory.HOSTING.value,
                title="Hosting, domain & deployment",
                description=f"Hosting/deployment target stated: {host_match.group(0).strip()}.",
                status=RequirementStatus.CONFIRMED.value,
                priority=PriorityLevel.P2.value,
                evidence_quote=host_match.group(0).strip(" ."),
                recommended_action="Confirm account access and deployment credentials",
                origin=FindingOrigin.RULE_ENGINE.value,
                confidence=0.9,
            )
        )

    # 8. Open-ended / technical ambiguity ("scalable", "etc.")
    constraint_vague = [
        h for h in vague_hits if h["category"] in {"constraint", "scope"} and not h["is_hedge"]
    ]
    if constraint_vague:
        c_terms = list(dict.fromkeys(h["term"] for h in constraint_vague))
        _put(
            CandidateFinding(
                canonical_key="constraint:non_functional_ambiguity",
                category=FindingCategory.CONSTRAINT.value,
                title="Open-ended scope & technical qualifiers",
                description=f"Ambiguous qualifier(s) require quantification: {', '.join(c_terms)}.",
                status=RequirementStatus.UNCLEAR.value,
                priority=PriorityLevel.P2.value,
                evidence_quote=constraint_vague[0]["term"],
                vague_terms=c_terms,
                recommended_action="Replace open-ended terms with measurable limits",
                origin=FindingOrigin.RULE_ENGINE.value,
                confidence=0.84,
            )
        )

    return list(candidates.values())


def merge_ai_and_rule_findings(
    ai_findings: List[CandidateFinding],
    rule_findings: List[CandidateFinding],
) -> List[CandidateFinding]:
    """Hybrid merge: keep validated AI findings and deduplicate semantically overlapping rule catches."""
    merged: Dict[str, CandidateFinding] = {}
    for item in ai_findings:
        merged[item.canonical_key] = item

    def _quote_overlap(a: Optional[str], b: Optional[str]) -> bool:
        qa = (a or "").strip().lower()
        qb = (b or "").strip().lower()
        if not qa or not qb:
            return False
        if qa == qb or qa in qb or qb in qa:
            return True
        ta = {w for w in re.findall(r"[a-z0-9]{3,}", qa)}
        tb = {w for w in re.findall(r"[a-z0-9]{3,}", qb)}
        return bool(ta and tb and len(ta & tb) / min(len(ta), len(tb)) >= 0.6)

    for item in rule_findings:
        existing = merged.get(item.canonical_key)
        if existing is None:
            # Semantic dedup: match same category + overlapping quote or shared vague term (kills duplicate 'quickly'/'modern').
            for cand in merged.values():
                if cand.category != item.category:
                    continue
                shared_vague = bool(set(v.lower() for v in cand.vague_terms) & set(v.lower() for v in item.vague_terms))
                same_quote = _quote_overlap(cand.evidence_quote, item.evidence_quote)
                both_deadline_gap = item.category == FindingCategory.DEADLINE.value and cand.status != RequirementStatus.CONFIRMED.value and item.status != RequirementStatus.CONFIRMED.value
                if shared_vague or same_quote or both_deadline_gap:
                    existing = cand
                    break
        if existing is None:
            merged[item.canonical_key] = item
        else:
            if existing.parsed_deadline is None and item.parsed_deadline is not None:
                existing.parsed_deadline = item.parsed_deadline
            if existing.parsed_budget_amount is None and item.parsed_budget_amount is not None:
                existing.parsed_budget_amount = item.parsed_budget_amount
                existing.parsed_budget_currency = item.parsed_budget_currency
            if existing.parsed_content_owner is None and item.parsed_content_owner is not None:
                existing.parsed_content_owner = item.parsed_content_owner
            combined_vague = list(dict.fromkeys(existing.vague_terms + item.vague_terms))
            existing.vague_terms = combined_vague
    return list(merged.values())
