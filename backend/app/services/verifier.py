from __future__ import annotations

from difflib import SequenceMatcher
import re
from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional, Sequence, Tuple

from app.core.enums import FindingCategory, RequirementStatus, ScopePhase
from app.data.vague_terms import HEDGE_MARKERS, VAGUE_TERM_RULES
from app.services.rule_engine import CandidateFinding, parse_explicit_budget, parse_explicit_date

_STOPWORDS = {
    "the", "and", "for", "with", "that", "this", "from", "will", "should", "have", "need",
    "build", "make", "add", "into", "your", "our", "all", "are", "was", "were", "has", "not",
    "but", "can", "may", "might", "also", "then", "than", "page", "site", "item", "scope",
    "target", "explicit", "feature", "deliverable", "requirement", "style", "criteria",
}

_CATEGORY_SUPPORT_ANCHORS: Dict[str, Tuple[str, ...]] = {
    FindingCategory.DEADLINE.value: (
        "deadline", "date", "target", "launch", "due", "by", "quickly", "asap", "soon",
        "urgent", "rush", "week", "month", "jan", "feb", "mar", "apr", "may", "jun",
        "jul", "aug", "sep", "oct", "nov", "dec", "202", "203",
    ),
    FindingCategory.BUDGET.value: (
        "budget", "cost", "price", "pricing", "fee", "rate", "usd", "inr", "eur", "gbp",
        "rs", "$", "₹", "€", "£", "cheap", "affordable", "reasonable", "lakh",
    ),
    FindingCategory.CONTENT_OWNERSHIP.value: (
        "content", "copy", "text", "image", "images", "photo", "photos", "asset", "assets",
        "logo", "brand", "provide", "supply", "deliver", "owner", "own",
    ),
    FindingCategory.DESIGN.value: (
        "design", "style", "modern", "clean", "sleek", "minimal", "professional",
        "aesthetic", "theme", "ui", "ux", "brand", "look", "feel", "attractive",
        "eye-catching", "premium", "simple", "intuitive", "user-friendly", "similar",
    ),
    FindingCategory.HOSTING.value: (
        "host", "hosted", "hosting", "deploy", "deployment", "domain", "aws", "vercel",
        "netlify", "azure", "gcp", "server", "cloud", "docker",
    ),
    FindingCategory.FEATURE.value: (
        "razorpay", "stripe", "paypal", "checkout", "payment", "payments",
        "login", "signin", "sign-in", "auth", "authentication", "dashboard",
        "admin", "catalog", "cart", "inventory", "booking", "appointment",
        "blog", "cms", "notification", "chat", "search", "analytics", "dark mode",
    ),
    FindingCategory.CONSTRAINT.value: (
        "scalable", "secure", "flexible", "etc", "everything", "standard",
        "ios", "android", "cross-platform", "platform", "performance", "compliance",
    ),
    FindingCategory.ACCEPTANCE_CRITERIA.value: (
        "acceptance", "criteria", "uat", "sign-off", "signoff", "test", "testing",
        "browser", "chrome", "safari", "firefox", "bug", "bugs", "performance", "lcp", "pass",
    ),
}


@dataclass
class VerifiedFinding:
    canonical_key: str
    category: str
    title: str
    description: str
    status: str
    priority: str
    phase: str
    is_scope_deferred: bool
    is_gap_detected: bool
    evidence_quote: Optional[str]
    evidence_char_start: Optional[int]
    evidence_char_end: Optional[int]
    evidence_span_valid: bool
    evidence_support_valid: bool
    evidence_verified: bool
    verification_reason: str
    vague_terms: List[str]
    recommended_action: str
    origin: str
    needs_human_review: bool
    confidence: float
    parsed_deadline: Optional[object] = None
    parsed_budget_amount: Optional[float] = None
    parsed_budget_currency: Optional[str] = None
    parsed_content_owner: Optional[str] = None
    match_method: str = "none"  # exact | normalized | fuzzy | none
    match_score: float = 0.0
    hallucination_stripped: bool = False
    why_label: str = ""
    extra_notes: List[str] = field(default_factory=list)


def _quote_to_regex(quote: str) -> re.Pattern[str]:
    """Build a whitespace-flexible, smart-quote/dash-tolerant regex preserving exact spans."""
    tokens = quote.strip().split()
    escaped_parts: List[str] = []
    for tok in tokens:
        buf: List[str] = []
        for ch in tok:
            if ch in {"'", "’", "‘"}:
                buf.append("['’‘]")
            elif ch in {'"', "“", "”"}:
                buf.append('["“”]')
            elif ch in {"-", "–", "—"}:
                buf.append("[-–—]")
            else:
                buf.append(re.escape(ch))
        escaped_parts.append("".join(buf))
    core = r"\s+".join(escaped_parts)
    prefix = r"(?<!\w)" if quote.strip()[0].isalnum() else ""
    suffix = r"(?!\w)" if quote.strip()[-1].isalnum() else ""
    return re.compile(prefix + core + suffix, re.IGNORECASE)


def _find_fuzzy_span(source_text: str, quote: str, threshold: float = 0.82) -> Tuple[bool, Optional[int], Optional[int], Optional[str], float]:
    """Sliding-window fuzzy span match catching minor punctuation/transcription drift."""
    q_clean = re.sub(r"\s+", " ", quote.strip().lower())
    if len(q_clean) < 10 or len(source_text) < 10:
        return False, None, None, None, 0.0
    q_words = re.findall(r"[a-z0-9]+", q_clean)
    if len(q_words) < 3:
        return False, None, None, None, 0.0

    # Tokenize source keeping character positions (cap to prevent O(N*W) CPU stalls on giant inputs).
    src_tokens = [(m.group(0).lower(), m.start(), m.end()) for m in re.finditer(r"[a-zA-Z0-9]+", source_text[:12000])]
    if len(src_tokens) < 3 or len(src_tokens) > 1800:
        return False, None, None, None, 0.0
    q_set = set(q_words)
    win_len = len(q_words)
    best = (0.0, -1, -1)
    for i in range(len(src_tokens)):
        # Quick anchor filter before running SequenceMatcher.
        end_idx = min(len(src_tokens), i + win_len + 2)
        for j in (min(len(src_tokens), i + max(2, win_len - 1)), min(len(src_tokens), i + win_len), end_idx):
            if j <= i:
                continue
            window_words = [t[0] for t in src_tokens[i:j]]
            overlap = len(q_set & set(window_words)) / max(1, len(q_set))
            if overlap < 0.65:
                continue
            c_start = src_tokens[i][1]
            c_end = src_tokens[j - 1][2]
            ratio = SequenceMatcher(None, q_clean, re.sub(r"\s+", " ", source_text[c_start:c_end].lower())).ratio()
            if ratio > best[0]:
                best = (ratio, c_start, c_end)
    if best[0] >= threshold and best[1] >= 0:
        return True, best[1], best[2], source_text[best[1]:best[2]], round(best[0], 3)
    return False, None, None, None, round(best[0], 3)


def find_verified_span(source_text: str, quote: Optional[str]) -> Tuple[bool, Optional[int], Optional[int], Optional[str]]:
    """Step 1: Verify supporting quote exists verbatim inside the source text."""
    if not quote or not quote.strip():
        return False, None, None, None
    cleaned = quote.strip().strip('"\'“”‘’')
    if len(cleaned) < 2:
        return False, None, None, None

    # Exact fast-path match
    idx = source_text.find(cleaned)
    if idx != -1:
        end = idx + len(cleaned)
        return True, idx, end, source_text[idx:end]

    # Case-insensitive / whitespace / smart-quote flexible match preserving original slice
    pattern = _quote_to_regex(cleaned)
    match = pattern.search(source_text)
    if match:
        return True, match.start(), match.end(), source_text[match.start():match.end()]

    return False, None, None, None


def _tokens(text: str) -> set[str]:
    words = re.findall(r"[a-z0-9]{2,}", text.lower())
    return {w for w in words if w not in _STOPWORDS}


def check_quote_support(
    *,
    category: str,
    title: str,
    canonical_key: str,
    quote: str,
) -> Tuple[bool, str]:
    """Step 2: Interpretation check — confirm quote text actually supports the finding."""
    quote_low = quote.lower()
    quote_tokens = _tokens(quote)
    claim_tokens = _tokens(f"{title} {canonical_key.replace(':', ' ').replace('_', ' ')}")

    if claim_tokens and (quote_tokens & claim_tokens):
        return True, "Quote contains matching domain terms supporting the finding."

    anchors = _CATEGORY_SUPPORT_ANCHORS.get(category, ())
    if anchors:
        for anchor in anchors:
            if anchor.isalpha():
                if re.search(rf"\b{re.escape(anchor)}\b", quote_low):
                    return True, f"Quote contains verified {category} indicator wording."
            elif anchor in quote_low:
                return True, f"Quote contains verified {category} indicator wording."

    # Numeric word equivalence (e.g. 'five' <-> '5')
    if ("five" in quote_low and "5" in title) or ("5" in quote_low and "five" in title.lower()):
        return True, "Quote matches numeric deliverable count."

    return False, "Quote exists in source text but does not clearly support the claimed finding."


def _quote_has_hedge(quote: str) -> bool:
    low = quote.lower()
    return any(marker in low for marker in HEDGE_MARKERS)


def _quote_is_explicit_deferral(quote: str) -> bool:
    low = quote.lower()
    return bool(
        re.search(r"\b(?:defer|postpone|move|push|skip|exclude)\b", low)
        and re.search(r"\b(?:phase\s*2|v2|next\s+phase|later)\b", low)
    )


def _quote_vague_terms(quote: str) -> List[str]:
    found: List[str] = []
    for rule in VAGUE_TERM_RULES:
        if re.search(rule.pattern, quote, re.IGNORECASE):
            found.append(rule.term)
    return list(dict.fromkeys(found))


def verify_finding(candidate: CandidateFinding, source_text: str) -> VerifiedFinding:
    """Run BriefReady's two-step evidence check and enforce status invariants."""
    status = candidate.status
    phase = candidate.phase
    is_deferred = candidate.is_scope_deferred
    needs_review = False
    reasons: List[str] = []

    span_valid, start, end, verbatim_slice = find_verified_span(source_text, candidate.evidence_quote)
    match_method = "none"
    match_score = 0.0
    hallucination_stripped = False
    if span_valid and candidate.evidence_quote:
        cleaned_cand = candidate.evidence_quote.strip().strip('"\'“”‘’')
        match_method = "exact" if source_text.find(cleaned_cand) != -1 else "normalized"
        match_score = 1.0
    elif candidate.evidence_quote:
        f_ok, f_start, f_end, f_slice, f_score = _find_fuzzy_span(source_text, candidate.evidence_quote)
        match_score = f_score
        if f_ok:
            span_valid, start, end, verbatim_slice = True, f_start, f_end, f_slice
            match_method = "fuzzy"

    support_valid = False
    verified = False
    quote_out = verbatim_slice if span_valid else candidate.evidence_quote
    vague_list = list(dict.fromkeys(candidate.vague_terms))

    if not candidate.evidence_quote:
        # Findings with no quote can NEVER be marked confirmed automatically.
        reasons.append("No supporting quote provided.")
        if status == RequirementStatus.CONFIRMED.value:
            status = RequirementStatus.MISSING.value
            hallucination_stripped = True
            reasons.append("Demoted from confirmed to missing because evidence quote is absent.")
        needs_review = True
    elif not span_valid:
        # Step 1 failed: unsupported / hallucinated quote is stripped and demoted.
        hallucination_stripped = True
        reasons.append(
            f"Grounding verifier caught ungrounded quote (best fuzzy match {match_score:.0%}); stripped and demoted to missing."
        )
        quote_out = None
        if status == RequirementStatus.CONFIRMED.value:
            status = RequirementStatus.MISSING.value
            reasons.append("Demoted from confirmed to missing pending human verification.")
        needs_review = True
    else:
        assert verbatim_slice is not None
        support_valid, support_msg = check_quote_support(
            category=candidate.category,
            title=candidate.title,
            canonical_key=candidate.canonical_key,
            quote=verbatim_slice,
        )
        if support_valid:
            verified = True
            reasons.append("Span check passed. " + support_msg)
        else:
            verified = False
            needs_review = True
            reasons.append("Span check passed, but support check failed: " + support_msg)
            if status == RequirementStatus.CONFIRMED.value:
                status = RequirementStatus.UNCLEAR.value
                reasons.append("Downgraded from confirmed to unclear due to weak evidence support.")

        # Collect any vague wording present directly inside the matched quote.
        for vt in _quote_vague_terms(verbatim_slice):
            if vt not in vague_list:
                vague_list.append(vt)

        # Hedge downgrade invariant: tentative language cannot remain confirmed Phase 1.
        if (
            status == RequirementStatus.CONFIRMED.value
            and _quote_has_hedge(verbatim_slice)
            and not _quote_is_explicit_deferral(verbatim_slice)
            and candidate.category not in {FindingCategory.DEADLINE.value, FindingCategory.BUDGET.value, FindingCategory.CONTENT_OWNERSHIP.value}
        ):
            status = RequirementStatus.UNCLEAR.value
            phase = ScopePhase.TBD.value
            is_deferred = True
            needs_review = True
            reasons.append("Downgraded to unclear because quote contains tentative/hedged wording.")

        # Deadline invariant: relative terms without an exact date must remain MISSING.
        if candidate.category == FindingCategory.DEADLINE.value and status == RequirementStatus.CONFIRMED.value:
            if candidate.parsed_deadline is None and parse_explicit_date(verbatim_slice) is None:
                status = RequirementStatus.MISSING.value
                needs_review = True
                reasons.append("Marked missing because no exact calendar date appears in the quote.")

        # Budget invariant: qualitative budget wording without numbers cannot be CONFIRMED.
        if candidate.category == FindingCategory.BUDGET.value and status == RequirementStatus.CONFIRMED.value:
            if candidate.parsed_budget_amount is None and parse_explicit_budget(verbatim_slice) is None:
                status = RequirementStatus.UNCLEAR.value
                needs_review = True
                reasons.append("Downgraded to unclear because no explicit numeric budget appears in the quote.")

        # Design invariant: subjective design terms alone cannot be CONFIRMED.
        if (
            candidate.category == FindingCategory.DESIGN.value
            and status == RequirementStatus.CONFIRMED.value
            and any(t.lower() in {"modern", "clean", "sleek", "minimal", "professional", "attractive", "nice"} for t in vague_list)
        ):
            status = RequirementStatus.UNCLEAR.value
            needs_review = True
            reasons.append("Downgraded to unclear because design description uses subjective wording.")

    # Never allow missing items with no quote to report verified=True.
    if status == RequirementStatus.MISSING.value and not candidate.evidence_quote:
        verified = False

    if hallucination_stripped:
        why_label = "Ungrounded claim stripped — AI quote did not match the source text."
    elif status == RequirementStatus.CONFIRMED.value and verified:
        via = "fuzzy-verified" if match_method == "fuzzy" else "exact verbatim"
        why_label = f"Confirmed — backed by {via} quote from the client source."
    elif status == RequirementStatus.UNCLEAR.value and vague_list:
        why_label = f"Unclear — uses subjective/hedged wording ({', '.join(vague_list[:3])})."
    elif status == RequirementStatus.UNCLEAR.value:
        why_label = "Unclear — mentioned, but needs concrete specifics or client confirmation."
    elif candidate.evidence_quote and status == RequirementStatus.MISSING.value:
        why_label = f"Missing — relative wording ('{candidate.evidence_quote}') lacks an exact value."
    else:
        why_label = "Missing — required decision for this project type was not stated."

    return VerifiedFinding(
        canonical_key=candidate.canonical_key,
        category=candidate.category,
        title=candidate.title,
        description=candidate.description,
        status=status,
        priority=candidate.priority,
        phase=phase,
        is_scope_deferred=is_deferred,
        is_gap_detected=(status == RequirementStatus.MISSING.value and not span_valid),
        evidence_quote=quote_out,
        evidence_char_start=start,
        evidence_char_end=end,
        evidence_span_valid=span_valid,
        evidence_support_valid=support_valid,
        evidence_verified=verified,
        verification_reason=" ".join(reasons),
        vague_terms=vague_list,
        recommended_action=candidate.recommended_action,
        origin=candidate.origin,
        needs_human_review=needs_review,
        confidence=candidate.confidence if verified else min(candidate.confidence, 0.55),
        parsed_deadline=candidate.parsed_deadline,
        parsed_budget_amount=candidate.parsed_budget_amount,
        parsed_budget_currency=candidate.parsed_budget_currency,
        parsed_content_owner=candidate.parsed_content_owner,
        match_method=match_method,
        match_score=match_score,
        hallucination_stripped=hallucination_stripped,
        why_label=why_label,
    )


def compute_grounding_stats(findings: Sequence[Any]) -> Dict[str, Any]:
    """Summarize live anti-hallucination grounding verification metrics."""
    quoted = [
        f for f in findings
        if not getattr(f, "is_gap_detected", False)
        or getattr(f, "hallucination_stripped", False)
        or "demoted from confirmed to missing" in (getattr(f, "verification_reason", "") or "").lower()
    ]
    verified_count = sum(1 for f in quoted if getattr(f, "evidence_verified", False))
    stripped_count = sum(
        1 for f in findings
        if getattr(f, "hallucination_stripped", False)
        or "grounding verifier caught ungrounded quote" in (getattr(f, "verification_reason", "") or "").lower()
    )
    fuzzy_count = sum(1 for f in findings if getattr(f, "match_method", "") == "fuzzy")
    total_checked = len(quoted)
    # After stripping/demoting hallucinations, remaining factual quotes are 100% grounded.
    active_confirmed = [f for f in findings if getattr(f, "status", "") == RequirementStatus.CONFIRMED.value]
    grounded_confirmed = sum(1 for f in active_confirmed if getattr(f, "evidence_verified", False) or getattr(f, "human_reviewed", False))
    pass_rate = round((grounded_confirmed / len(active_confirmed)) * 100, 1) if active_confirmed else 100.0
    raw_rate = round((verified_count / total_checked) * 100, 1) if total_checked else 100.0
    return {
        "total_claims_checked": total_checked,
        "verified_claims": verified_count,
        "fuzzy_matched_claims": fuzzy_count,
        "hallucinations_stripped": stripped_count,
        "active_confirmed": len(active_confirmed),
        "grounded_confirmed": grounded_confirmed,
        "grounding_pass_rate": pass_rate,
        "raw_quote_hit_rate": raw_rate,
        "badge_label": f"{int(pass_rate)}% Grounded" if pass_rate == int(pass_rate) else f"{pass_rate}% Grounded",
    }
