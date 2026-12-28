from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Dict, List, Optional, Sequence

_EMAIL_RE = re.compile(r"\b[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}\b")

# Matches international / Indian (+91) / US phone formats while rejecting dates and money.
_PHONE_RE = re.compile(
    r"(?<![A-Za-z0-9$₹€£.,])"
    r"(?:"
    r"\+\d{1,3}[\s.\-]?\(?\d{2,5}\)?[\s.\-]?\d{3,5}[\s.\-]?\d{3,5}"
    r"|"
    r"\(\d{3}\)[\s.\-]?\d{3}[\s.\-]?\d{4}"
    r"|"
    r"(?:0)?[6-9]\d{4}[\s\-]?\d{5}"
    r")"
    r"(?![A-Za-z0-9])"
)

_NAME_INTRO_PATTERNS = (
    re.compile(r"\b(?:i am|i'm|my name is|this is)\s+([A-Z][a-z]{1,20}(?:\s+[A-Z][a-z]{1,20}){0,2})\b"),
    re.compile(r"(?:regards|sincerely|thanks|best|cheers|from|client)\s*[,:\-]\s*([A-Z][a-z]{1,20}(?:\s+[A-Z][a-z]{1,20}){0,2})\b", re.IGNORECASE),
)

_COMPANY_SUFFIX_RE = re.compile(
    r"\b([A-Z][A-Za-z0-9&.'\-]{1,24}(?:\s+[A-Z][A-Za-z0-9&.'\-]{1,24}){0,3}\s+"
    r"(?:Pvt\.?\s*Ltd\.?|Private\s+Limited|LLP|LLC|Inc\.?|Corp\.?|Corporation|Ltd\.?|Limited|GmbH|Technologies|Solutions|Enterprises|Advisory|Consulting|Ventures|Labs|Group|Studios?))\b"
)

_COMPANY_INTRO_RE = re.compile(
    r"\b(?:from|at|company|organization|organisation|client\s+company)\s*[:\-]?\s+"
    r"([A-Z][A-Za-z0-9&.'\-]{1,24}(?:\s+[A-Z][A-Za-z0-9&.'\-]{1,24}){0,2})\b"
)

_CARD_RE = re.compile(r"(?<!\d)(?:\d{4}[\s\-]?){3}\d{4}(?!\d)")
_SECRET_RE = re.compile(
    r"\b(?:"
    r"AIza[0-9A-Za-z_\-]{20,}"
    r"|sk-(?:live-|proj-)?[0-9A-Za-z_\-]{20,}"
    r"|ghp_[0-9A-Za-z]{20,}"
    r"|AKIA[0-9A-Z]{16}"
    r"|xox[baprs]-[0-9A-Za-z\-]{12,}"
    r"|eyJ[0-9A-Za-z_\-]{10,}\.[0-9A-Za-z_\-]{10,}\.[0-9A-Za-z_\-]{10,}"
    r")\b"
)
_UPI_RE = re.compile(r"\b[A-Za-z0-9._\-]{2,40}@(?:okaxis|okhdfcbank|okicici|oksbi|ybl|ibl|axl|paytm|upi|apl|fbl)\b", re.IGNORECASE)
_PAN_RE = re.compile(r"\b[A-Z]{5}\d{4}[A-Z]\b")
_AADHAAR_RE = re.compile(r"(?<!\d)(?<!\d\s)(?<!\d\-)\d{4}[\s\-]\d{4}[\s\-]\d{4}(?![\s\-]?\d)")
_GSTIN_RE = re.compile(r"\b\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]\b")


def _luhn_valid(digits: str) -> bool:
    nums = [int(ch) for ch in digits if ch.isdigit()]
    if len(nums) != 16:
        return False
    total = 0
    for i, n in enumerate(reversed(nums)):
        if i % 2 == 1:
            n *= 2
            if n > 9:
                n -= 9
        total += n
    return total % 10 == 0

_COMPANY_STOPWORDS = {
    "build", "need", "modern", "website", "phase", "phase 1", "phase 2", "march", "april", "may",
    "june", "july", "august", "september", "october", "november", "december", "january", "february",
    "slack", "whatsapp", "figma", "stripe", "razorpay", "vercel", "netlify", "chrome", "safari",
    "client", "home", "about", "contact", "menu", "login", "admin", "the", "our", "this", "that",
    "northstar",  # handled explicitly when suffix/intro matches
}

_NON_NAME_STOPWORDS = {
    "hi", "hello", "hey", "team", "client", "admin", "support", "please", "thank", "thanks",
    "build", "need", "modern", "website", "project", "phase", "budget", "deadline", "target",
    "reach", "email", "call", "quick", "quickly", "company", "group", "studio", "agency",
    "also", "add", "defer", "keep", "hosted", "launch", "we", "our", "you", "your",
    "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday",
    "january", "february", "march", "april", "may", "june", "july", "august",
    "september", "october", "november", "december",
}


@dataclass
class PIIMaskResult:
    masked_text: str
    redaction_map: Dict[str, str] = field(default_factory=dict)
    counts: Dict[str, int] = field(default_factory=dict)
    enabled: bool = True

    def summary(self) -> Dict[str, object]:
        total = sum(self.counts.values())
        return {
            "enabled": self.enabled,
            "masked_before_ai": self.enabled,
            "total_masked": total,
            "counts": dict(self.counts),
        }


def _looks_like_person_name(candidate: str) -> bool:
    tokens = [tok.strip(".,;: ") for tok in candidate.split() if tok.strip(".,;: ")]
    if not tokens or len(tokens) > 3:
        return False
    for tok in tokens:
        if tok.lower() in _NON_NAME_STOPWORDS:
            return False
        if not tok[0].isupper() or not tok.isalpha():
            return False
    return True


def mask_pii(
    text: str,
    *,
    enabled: bool = True,
    known_names: Optional[Sequence[str]] = None,
    token_prefix: str = "",
) -> PIIMaskResult:
    """Mask emails, phones, names, companies, UPI/PAN/Aadhaar/GSTIN, cards (Luhn), and API secrets."""
    if not enabled:
        return PIIMaskResult(masked_text=text, redaction_map={}, counts={}, enabled=False)

    masked = text
    redaction_map: Dict[str, str] = {}
    value_to_token: Dict[str, str] = {}
    counts: Dict[str, int] = {
        "email": 0, "phone": 0, "person": 0, "company": 0,
        "secret": 0, "card": 0, "upi": 0, "gov_id": 0,
    }

    def _register(entity_type: str, raw_val: str) -> str:
        norm_key = f"{entity_type}:{raw_val.lower()}"
        if norm_key in value_to_token:
            return value_to_token[norm_key]
        counts[entity_type] += 1
        prefix = entity_type.upper()
        placeholder = f"[{token_prefix}{prefix}_{counts[entity_type]}]"
        value_to_token[norm_key] = placeholder
        redaction_map[placeholder] = raw_val
        return placeholder

    # 0. API secrets, JWTs, Luhn-valid payment cards, Indian gov IDs & UPI handles first
    masked = _SECRET_RE.sub(lambda m: _register("secret", m.group(0)), masked)
    masked = _CARD_RE.sub(
        lambda m: _register("card", m.group(0)) if _luhn_valid(m.group(0)) else m.group(0),
        masked,
    )
    masked = _GSTIN_RE.sub(lambda m: _register("gov_id", m.group(0)), masked)
    masked = _PAN_RE.sub(lambda m: _register("gov_id", m.group(0)), masked)
    masked = _AADHAAR_RE.sub(lambda m: _register("gov_id", m.group(0)), masked)
    masked = _UPI_RE.sub(lambda m: _register("upi", m.group(0)), masked)

    # 1. Emails first so phone regex never consumes digits inside emails.
    masked = _EMAIL_RE.sub(lambda m: _register("email", m.group(0)), masked)

    # 2. Phone numbers (verify digit count >= 8 and <= 15).
    def _phone_sub(match: re.Match[str]) -> str:
        candidate = match.group(0).strip()
        digits = re.sub(r"\D", "", candidate)
        if len(digits) < 8 or len(digits) > 15:
            return candidate
        return _register("phone", candidate)

    masked = _PHONE_RE.sub(_phone_sub, masked)

    # 3. Known explicit names (longest first, case-insensitive word boundary).
    names_to_mask: List[str] = []
    if known_names:
        for name in known_names:
            cleaned = (name or "").strip()
            if len(cleaned) >= 3 and _looks_like_person_name(cleaned):
                names_to_mask.append(cleaned)

    # 4. Salutation / intro patterns for person names.
    for pattern in _NAME_INTRO_PATTERNS:
        for m in pattern.finditer(masked):
            candidate = m.group(1).strip()
            # Stop at common trailing prepositions such as "from Northstar".
            candidate = re.split(r"\s+(?:from|at|here|of|with)\b", candidate, maxsplit=1)[0].strip()
            if _looks_like_person_name(candidate):
                names_to_mask.append(candidate)

    for name in sorted(set(names_to_mask), key=len, reverse=True):
        pat = re.compile(r"(?<!\w)" + re.escape(name) + r"(?!\w)", re.IGNORECASE)
        if pat.search(masked):
            placeholder = _register("person", name)
            masked = pat.sub(placeholder, masked)

    # 5. Company names (legal suffix or explicit intro phrase like "from Acme Ops")
    company_candidates: List[str] = []
    for m in _COMPANY_SUFFIX_RE.finditer(masked):
        cand = m.group(1).strip()
        if cand.lower() not in _COMPANY_STOPWORDS and not cand.startswith("["):
            company_candidates.append(cand)
    for m in _COMPANY_INTRO_RE.finditer(masked):
        cand = m.group(1).strip()
        first_low = cand.split()[0].lower()
        if (
            cand.lower() not in _COMPANY_STOPWORDS
            and first_low not in _NON_NAME_STOPWORDS
            and first_low not in {"aws", "gcp", "azure", "india", "usa", "uk", "stripe", "razorpay", "vercel", "figma", "slack", "whatsapp", "excel", "google", "ios", "android", "client", "our"}
            and not cand.startswith("[")
            and len(cand) >= 4
        ):
            company_candidates.append(cand)

    for comp in sorted(set(company_candidates), key=len, reverse=True):
        pat = re.compile(r"(?<!\w)" + re.escape(comp) + r"(?!\w)", re.IGNORECASE)
        if pat.search(masked):
            placeholder = _register("company", comp)
            masked = pat.sub(placeholder, masked)

    return PIIMaskResult(
        masked_text=masked,
        redaction_map=redaction_map,
        counts={k: v for k, v in counts.items() if v > 0},
        enabled=True,
    )


def unmask_text(text: Optional[str], redaction_map: Dict[str, str]) -> Optional[str]:
    """Restore placeholders in memory so quotes align against the original source text."""
    if text is None or not redaction_map:
        return text
    restored = text
    for placeholder in sorted(redaction_map.keys(), key=len, reverse=True):
        restored = restored.replace(placeholder, redaction_map[placeholder])
    return restored
