from __future__ import annotations

import hashlib
import io
import json
import re
import zipfile
from datetime import date, timedelta
from typing import Any, Dict, List, Optional, Sequence, Tuple
from xml.etree import ElementTree as ET

from app.services.rule_engine import parse_explicit_budget, parse_explicit_date

# ---------------------------------------------------------------------------
# 1. Messy Chat Dump Cleaner (WhatsApp / Slack / Telegram / iMessage)
# ---------------------------------------------------------------------------
_WA_BRACKET_RE = re.compile(
    r"^\[\d{1,2}[/.\-]\d{1,2}[/.\-]\d{2,4},?\s+\d{1,2}:\d{2}(?::\d{2})?(?:\s*[APap][Mm])?\]\s*([^:\n]{1,40}):\s*(.*)$"
)
_WA_DASH_RE = re.compile(
    r"^\d{1,2}[/.\-]\d{1,2}[/.\-]\d{2,4},?\s+\d{1,2}:\d{2}(?:\s*[APap][Mm])?\s*[\-–]\s*([^:\n]{1,40}):\s*(.*)$"
)
_SLACK_HEADER_RE = re.compile(
    r"^([A-Za-z][A-Za-z0-9._\-\s]{0,36}?)\s{1,}(?:APP\s+)?\[?\d{1,2}:\d{2}(?:\s*[APap][Mm])?\]?(?:\s+edited)?\s*$"
)
_NOISE_LINE_RE = re.compile(
    r"^(?:messages and calls are end-to-end encrypted.*|<media omitted>|image omitted|audio omitted|sticker omitted|"
    r"this message was deleted|you deleted this message|forwarded(?:\s+many\s+times)?|^\d+\s+repl(?:y|ies)\s*$|"
    r"sent from my iphone|get outlook for .*|wrote:|on\s+\w{3},\s+\w{3}\s+\d+.*wrote:)$",
    re.IGNORECASE,
)


def clean_chat_dump(raw_text: str) -> Dict[str, Any]:
    """Strip WhatsApp/Slack timestamps & formatting noise while keeping speaker labels intact."""
    lines = (raw_text or "").replace("\r\n", "\n").replace("\r", "\n").split("\n")
    cleaned: List[str] = []
    speakers: List[str] = []
    removed_lines = 0
    noise_chars_removed = 0
    pending_speaker: Optional[str] = None

    for line in lines:
        raw_line = line
        stripped = line.strip()
        if not stripped:
            if cleaned and cleaned[-1] != "":
                cleaned.append("")
            continue
        if _NOISE_LINE_RE.match(stripped):
            removed_lines += 1
            noise_chars_removed += len(raw_line)
            continue

        # Strip Slack reaction / shortcode clutter like :thumbsup: :white_check_mark:
        de_emoji = re.sub(r":[a-z0-9_+\-]{2,28}:", "", stripped).strip()
        noise_chars_removed += max(0, len(stripped) - len(de_emoji))
        stripped = de_emoji
        if not stripped:
            removed_lines += 1
            continue

        m = _WA_BRACKET_RE.match(stripped) or _WA_DASH_RE.match(stripped)
        if m:
            speaker, body = m.group(1).strip(), m.group(2).strip()
            if speaker and speaker not in speakers:
                speakers.append(speaker)
            if not body or _NOISE_LINE_RE.match(body):
                removed_lines += 1
                continue
            out = f"{speaker}: {body}"
            noise_chars_removed += max(0, len(raw_line) - len(out))
            cleaned.append(out)
            pending_speaker = None
            continue

        ms = _SLACK_HEADER_RE.match(stripped)
        if ms:
            pending_speaker = ms.group(1).strip()
            if pending_speaker and pending_speaker not in speakers:
                speakers.append(pending_speaker)
            noise_chars_removed += len(raw_line)
            removed_lines += 1
            continue

        if pending_speaker:
            cleaned.append(f"{pending_speaker}: {stripped}")
            pending_speaker = None
        else:
            # Drop leading bullet junk & double spaces
            norm = re.sub(r"[ \t]{2,}", " ", stripped)
            cleaned.append(norm)

    result_text = "\n".join(cleaned).strip()
    return {
        "cleaned_text": result_text,
        "original_chars": len(raw_text or ""),
        "cleaned_chars": len(result_text),
        "noise_chars_removed": max(0, len(raw_text or "") - len(result_text)),
        "lines_removed": removed_lines,
        "speakers_detected": speakers,
        "detected_format": (
            "whatsapp"
            if any(_WA_BRACKET_RE.match(l.strip()) or _WA_DASH_RE.match(l.strip()) for l in lines)
            else "slack"
            if any(_SLACK_HEADER_RE.match(l.strip()) for l in lines)
            else "generic_text"
        ),
    }


# ---------------------------------------------------------------------------
# 2. Local File Extractors (DOCX stdlib fallback + PDF via PyMuPDF)
# ---------------------------------------------------------------------------
def extract_docx_bytes(data: bytes) -> str:
    """Extract paragraphs & tables from DOCX using python-docx or safe stdlib XML fallback."""
    try:
        from docx import Document  # type: ignore

        doc = Document(io.BytesIO(data))
        parts = [p.text for p in doc.paragraphs if p.text.strip()]
        for table in doc.tables:
            for row in table.rows:
                row_txt = " | ".join(c.text.strip() for c in row.cells)
                if row_txt.strip(" |"):
                    parts.append(row_txt)
        return "\n".join(parts).strip()
    except ImportError:
        pass

    # Safe pure-stdlib fallback (zip-bomb capped & defusedxml when available).
    with zipfile.ZipFile(io.BytesIO(data)) as zf:
        if "word/document.xml" not in zf.namelist():
            raise ValueError("Missing word/document.xml in DOCX archive.")
        info = zf.getinfo("word/document.xml")
        if info.file_size > 20 * 1024 * 1024:
            raise ValueError("DOCX XML exceeds safe decompression limit.")
        xml_bytes = zf.read("word/document.xml")

    try:
        from defusedxml import ElementTree as SafeET  # type: ignore

        root = SafeET.fromstring(xml_bytes)
    except Exception:
        root = ET.fromstring(xml_bytes)

    ns = {"w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main"}
    lines: List[str] = []
    for p in root.findall(".//w:p", ns):
        txt = "".join(t.text or "" for t in p.findall(".//w:t", ns)).strip()
        if txt:
            lines.append(txt)
    return "\n".join(lines).strip()


def extract_pdf_bytes_local(data: bytes) -> Tuple[str, int]:
    """Extract page-tagged text from PDF locally using PyMuPDF when installed."""
    try:
        try:
            import pymupdf as fitz  # type: ignore
        except ImportError:
            import fitz  # type: ignore

        doc = fitz.open(stream=data, filetype="pdf")
        pages: List[str] = []
        for idx, page in enumerate(doc, start=1):
            if idx > 80:
                pages.append(f"[Truncated after 80 pages; total {len(doc)} pages]")
                break
            txt = (page.get_text("text") or "").strip()
            if txt:
                pages.append(f"[Page {idx}]\n{txt}")
        return "\n\n".join(pages).strip(), len(doc)
    except ImportError as exc:
        raise RuntimeError("Local PDF extractor (pymupdf) is not installed.") from exc


# ---------------------------------------------------------------------------
# 3. Domain Auto-Detection
# ---------------------------------------------------------------------------
_DOMAIN_RULES: Tuple[Tuple[str, Tuple[str, ...]], ...] = (
    ("video_editing", ("video edit", "reel", "reels", "youtube video", "premiere", "after effects", "captions", "subtitles", "raw footage", "b-roll", "color grading", "shorts", "tiktok video")),
    ("ui_ux", ("figma", "wireframe", "prototype", "design system", "ui/ux", "ui ux", "mockups", "user research", "design screens")),
    ("content", ("copywriting", "blog post", "seo article", "newsletter copy", "content writing", "case study writing", "ghostwrite", "word count", "tone of voice")),
    ("ai_automation", ("ai agent", "chatbot", "rag", "llm", "n8n", "zapier", "make.com", "automation workflow", "prompt", "openai", "gemini api", "ai assistant", "scraping")),
    ("ecommerce", ("e-commerce", "ecommerce", "online store", "shopify", "woocommerce", "product catalog", "shopping cart", "checkout", "razorpay", "inventory")),
    ("mobile_app", ("mobile app", "ios app", "android app", "flutter", "react native", "app store", "play store", "swift", "kotlin")),
    ("saas_mvp", ("saas", "multi-tenant", "subscription", "mvp", "billing plans", "tenant", "onboarding flow", "user portal")),
    ("web_app", ("web app", "web application", "dashboard", "portal", "booking system", "admin panel", "crm", "platform")),
    ("website", ("website", "landing page", "5-page", "five-page", "brochure site", "portfolio site", "redesign")),
)


def detect_project_domain(text: str) -> Dict[str, Any]:
    low = (text or "").lower()
    scores: Dict[str, int] = {}
    matched_kw: Dict[str, List[str]] = {}
    for domain, keywords in _DOMAIN_RULES:
        # Word-boundary matching avoids false positives like "rag" in "storage" or "cart" in "carton".
        hits = [kw for kw in keywords if re.search(rf"\b{re.escape(kw)}\b", low)]
        if hits:
            scores[domain] = len(hits)
            matched_kw[domain] = hits
    if not scores:
        return {"project_type": "general", "confidence": 0.4, "matched_keywords": []}
    best = max(scores.items(), key=lambda kv: kv[1])[0]
    conf = min(0.97, 0.55 + scores[best] * 0.12)
    return {"project_type": best, "confidence": round(conf, 2), "matched_keywords": matched_kw[best][:6]}


# ---------------------------------------------------------------------------
# 4. Iceberg Feature Detector (Hidden Complexity Alerts)
# ---------------------------------------------------------------------------
_ICEBERG_RULES: Tuple[Dict[str, Any], ...] = (
    {
        "id": "iceberg_login",
        "pattern": r"\b(?:simple|basic|just(?:\s+a)?|quick|standard)?\s*(?:user\s+)?(?:login|auth(?:entication)?|sign[\s\-]?in)\b",
        "label": "Hidden complexity: Authentication",
        "severity": "high",
        "questions": [
            "Email/password only, Google/OAuth SSO, or OTP/magic link?",
            "Password reset flow, email verification, and MFA/2FA?",
            "Single user role or Admin / Staff / Customer permission levels?",
            "GDPR account deletion, session timeout, and lockout protection?",
        ],
    },
    {
        "id": "iceberg_payment",
        "pattern": r"\b(?:simple|basic|just|quick)?\s*(?:payment|payments|checkout|stripe|razorpay|paypal|billing)\b",
        "label": "Hidden complexity: Payments & Billing",
        "severity": "high",
        "questions": [
            "One-time checkout or recurring subscriptions / trials?",
            "Who owns the merchant account & KYC verification?",
            "Refunds, failed payment retries, webhooks, and GST/VAT invoices?",
            "Supported currencies and coupon/discount logic?",
        ],
    },
    {
        "id": "iceberg_excel",
        "pattern": r"\b(?:sync(?:\s+with)?\s+(?:excel|sheets|google\s+sheets|airtable)|csv\s+import|excel\s+integration)\b",
        "label": "Hidden complexity: Spreadsheet Sync",
        "severity": "high",
        "questions": [
            "One-way import/export or real-time two-way sync?",
            "Conflict resolution when both app & sheet are edited simultaneously?",
            "Malformed rows, column renames, duplicate handling, and max row count?",
            "Scheduled polling interval vs. manual button trigger?",
        ],
    },
    {
        "id": "iceberg_marketplace",
        "pattern": r"\blike\s+(?:uber|airbnb|amazon|netflix|spotify|instagram|whatsapp|swiggy|zomato)\b",
        "label": "Hidden complexity: Marketplace / Giant App Analogy",
        "severity": "critical",
        "questions": [
            "Which 3 core flows are strictly MVP vs. years of R&D?",
            "Two-sided roles (buyers & sellers/drivers), payouts, disputes, and ratings?",
            "Real-time maps/streaming/chat infrastructure & hosting budget?",
        ],
    },
    {
        "id": "iceberg_admin",
        "pattern": r"\b(?:simple|basic|quick)?\s*(?:admin\s+(?:panel|dashboard|portal)|back[\s\-]?office)\b",
        "label": "Hidden complexity: Admin Dashboard",
        "severity": "medium",
        "questions": [
            "CRUD tables only, or charts, CSV export, audit logs, and bulk edits?",
            "Approval workflows, role-based visibility, and impersonation?",
        ],
    },
    {
        "id": "iceberg_ai",
        "pattern": r"\b(?:add\s+ai|smart\s+chatbot|ai\s+assistant|ai\s+chatbot|auto[\s\-]?reply\s+ai|rag)\b",
        "label": "Hidden complexity: AI / LLM Feature",
        "severity": "high",
        "questions": [
            "Who pays ongoing LLM API & vector DB token costs?",
            "What accuracy bar & hallucination guardrail is required?",
            "Data privacy rules (PII masking, zero-retention, opt-out)?",
            "Fallback when the AI is uncertain or API is down?",
        ],
    },
    {
        "id": "iceberg_notifications",
        "pattern": r"\b(?:push\s+notifications?|email\s+alerts?|sms\s+alerts?|notifications?)\b",
        "label": "Hidden complexity: Notifications",
        "severity": "medium",
        "questions": [
            "Which channels: Email, SMS, WhatsApp, or Web/Mobile Push?",
            "Who pays SMS/WhatsApp provider fees & template approvals?",
            "User opt-out preferences and retry handling?",
        ],
    },
    {
        "id": "iceberg_offline",
        "pattern": r"\b(?:offline\s+mode|works?\s+offline|real[\s\-]?time\s+sync|multi[\s\-]?tenant)\b",
        "label": "Hidden complexity: Architecture Requirement",
        "severity": "high",
        "questions": [
            "Conflict resolution rules when reconnecting after offline edits?",
            "Tenant isolation requirements (shared DB vs. isolated DB)?",
        ],
    },
)


_NEG_PREFIX_RE = re.compile(r"\b(?:no|not|without|avoid|exclude|excluding|never|zero|skip)\b(?:\s+\w+){0,2}\s*$", re.IGNORECASE)


def _is_negated_before(text: str, start_idx: int) -> bool:
    prefix = text[max(0, start_idx - 28):start_idx]
    return bool(_NEG_PREFIX_RE.search(prefix))


def detect_iceberg_features(text: str) -> List[Dict[str, Any]]:
    hits: List[Dict[str, Any]] = []
    src = text or ""
    for rule in _ICEBERG_RULES:
        for m in re.finditer(rule["pattern"], src, re.IGNORECASE):
            if _is_negated_before(src, m.start()):
                continue
            hits.append(
                {
                    "id": rule["id"],
                    "phrase": m.group(0).strip(),
                    "label": rule["label"],
                    "severity": rule["severity"],
                    "hidden_decisions": rule["questions"],
                    "note": "BriefReady flags unstated decisions only — no answers are assumed.",
                }
            )
            break
    return hits


# ---------------------------------------------------------------------------
# 5. Client Red-Flag & Scope-Creep Radar
# ---------------------------------------------------------------------------
_RED_FLAG_RULES: Tuple[Dict[str, Any], ...] = (
    {
        "id": "rf_unlimited_rev",
        "pattern": r"\b(?:unlimited\s+revisions?|revise\s+until\s+(?:happy|satisfied|perfect)|tweak\s+as\s+needed|as\s+many\s+edits)\b",
        "title": "Unlimited revisions trap",
        "severity": "critical",
        "boundary_wording": "Happy to polish this together! My standard quote includes 2 consolidated revision rounds; any extra rounds after sign-off are billed at an agreed hourly/per-round rate.",
    },
    {
        "id": "rf_unpaid_spec",
        "pattern": r"\b(?:free\s+(?:sample|test|trial|prototype|mockup|discovery)|quick\s+demo\s+first|pay\s+after\s+launch|revenue\s+share|equity\s+only|good\s+for\s+(?:your\s+)?portfolio|exposure)\b",
        "title": "Unpaid work / deferred payment risk",
        "severity": "critical",
        "boundary_wording": "I don't take on unpaid spec work or launch-contingent fees, though I can share relevant case studies or scope a small paid discovery milestone first.",
    },
    {
        "id": "rf_vague_metrics",
        "pattern": r"\b(?:go\s+viral|guaranteed\s+(?:sales|leads|ranking|traffic|#1)|make\s+it\s+pop|wow\s+factor|blow\s+people\s+away)\b",
        "title": "Unmeasurable success metric",
        "severity": "high",
        "boundary_wording": "To make sure we both know when Phase 1 succeeds, let's tie sign-off to objective deliverables (pages, flows, performance, and QA checks) rather than market outcomes we can't unilaterally guarantee.",
    },
    {
        "id": "rf_creep_language",
        "pattern": r"\b(?:quick\s+favor|while\s+you(?:'re|\s+are)\s+at\s+it|should\s+only\s+take\s+(?:\d+\s*min|a\s+second|an\s+hour)|tiny\s+extra|just\s+one\s+small\s+thing)\b",
        "title": "Scope-creep framing",
        "severity": "high",
        "boundary_wording": "Good idea! Since that wasn't in our signed Phase 1 brief, I can quote it as a quick add-on or queue it for Phase 2 so we don't risk our current launch date.",
    },
    {
        "id": "rf_no_approval_window",
        "pattern": r"\b(?:we(?:'ll|\s+will)\s+review\s+whenever|no\s+rush\s+on\s+our\s+end|multiple\s+stakeholders\s+will\s+decide\s+later|boss\s+will\s+check\s+at\s+the\s+end)\b",
        "title": "Missing approval SLA / late stakeholder risk",
        "severity": "medium",
        "boundary_wording": "To protect the target launch date, let's name one final approver and agree on a 2-business-day review window for each milestone.",
    },
    {
        "id": "rf_all_at_end",
        "pattern": r"\b(?:100%\s+on\s+delivery|pay\s+everything\s+at\s+the\s+end|no\s+advance|no\s+deposit)\b",
        "title": "No milestone deposit",
        "severity": "high",
        "boundary_wording": "To reserve build capacity, I work on milestone billing (typically 50% kickoff deposit, 25% staging review, 25% final handover).",
    },
)


def detect_red_flags(text: str) -> List[Dict[str, Any]]:
    flags: List[Dict[str, Any]] = []
    src = text or ""
    for rule in _RED_FLAG_RULES:
        for m in re.finditer(rule["pattern"], src, re.IGNORECASE):
            if _is_negated_before(src, m.start()):
                continue
            flags.append(
                {
                    "id": rule["id"],
                    "phrase": m.group(0).strip(),
                    "title": rule["title"],
                    "severity": rule["severity"],
                    "boundary_wording": rule["boundary_wording"],
                }
            )
            break
    return flags


# ---------------------------------------------------------------------------
# 6. Contradiction & Implicit Dependency Detector
# ---------------------------------------------------------------------------
_DEPENDENCY_RULES: Tuple[Tuple[str, str, List[str]], ...] = (
    (r"\b(?:blog|cms|articles?)\b", "Blog / CMS", ["Who writes and uploads ongoing articles?", "Which CMS platform (headless, Notion, WordPress, custom)?", "Who owns SEO metadata & cover images?"]),
    (r"\b(?:login|auth(?:entication)?|user\s+accounts?)\b", "Login / Auth", ["Email provider (SMTP/Resend/SES) for password reset & verification emails.", "Defined user roles and session expiration rules."]),
    (r"\b(?:payments?|stripe|razorpay|checkout)\b", "Payments", ["Merchant KYC approval & webhook secret ownership.", "Refund/cancellation workflow and tax/GST invoice format."]),
    (r"\b(?:booking|appointments?)\b", "Booking System", ["Calendar integration (Google/Outlook) & timezone rules.", "No-show/cancellation window and reminder emails."]),
    (r"\b(?:e[\s\-]?commerce|online\s+store|shopping\s+cart)\b", "E-Commerce", ["Shipping rate matrix, taxes, order confirmation emails & inventory source."]),
    (r"\b(?:multi[\s\-]?language|localization|i18n)\b", "Multi-Language", ["Who supplies verified translations (human vs. AI)?", "RTL layout requirement (e.g. Arabic/Hebrew)?"]),
    (r"\b(?:analytics|tracking)\b", "Analytics", ["Cookie/GDPR consent banner and exact conversion events to track."]),
    (r"\b(?:mobile\s+app|ios|android)\b", "Mobile App", ["Apple Developer ($99/yr) & Google Play ($25) account ownership and store review buffer (3–10 days)."]),
)


def detect_contradictions_and_dependencies(text: str, findings: Sequence[Any] = ()) -> Dict[str, List[Dict[str, Any]]]:
    low = (text or "").lower()
    contradictions: List[Dict[str, Any]] = []

    heavy_scope = bool(re.search(r"\b(?:full\s+e[\s\-]?commerce|marketplace|multi[\s\-]?tenant|mobile\s+app|admin\s+dashboard|inventory|saas)\b", low))
    simple_claim = bool(re.search(r"\b(?:super\s+simple|very\s+simple|quick\s+one|minimal\s+brochure|tiny\s+site|just\s+a\s+simple)\b", low))
    rush_claim = bool(re.search(r"\b(?:by\s+friday|by\s+tomorrow|in\s+[123]\s+days?|this\s+week|urgent|asap)\b", low))
    low_budget = bool(re.search(r"\b(?:cheap|low[\s\-]?budget|tight\s+budget|very\s+small\s+budget)\b", low))

    if heavy_scope and simple_claim:
        contradictions.append(
            {
                "id": "contra_heavy_vs_simple",
                "severity": "critical",
                "title": "Complex scope described as 'simple'",
                "detail": "Request combines high-complexity systems (e-commerce/dashboard/marketplace/app) with 'simple/minimal' framing.",
                "suggestion": "Break down exact MVP features and explicitly confirm what is deferred to Phase 2.",
            }
        )
    if heavy_scope and rush_claim:
        contradictions.append(
            {
                "id": "contra_heavy_vs_rush",
                "severity": "critical",
                "title": "Heavy scope vs. compressed deadline",
                "detail": "Complex features requested on an urgent timeline (days/this week/ASAP).",
                "suggestion": "Offer a thin Phase 1 launch cut or extend the delivery window.",
            }
        )
    if heavy_scope and low_budget:
        contradictions.append(
            {
                "id": "contra_heavy_vs_budget",
                "severity": "high",
                "title": "Heavy scope vs. low-budget expectation",
                "detail": "Full-featured scope conflicts with 'cheap/low-budget' phrasing.",
                "suggestion": "Anchor a numeric budget floor before estimating.",
            }
        )
    if re.search(r"\bfixed\s+(?:price|budget|scope)\b", low) and re.search(r"\b(?:etc\.?|unlimited|figure\s+it\s+out|as\s+we\s+go)\b", low):
        contradictions.append(
            {
                "id": "contra_fixed_vs_open",
                "severity": "high",
                "title": "Fixed price vs. open-ended scope",
                "detail": "Request expects fixed pricing while leaving scope open-ended ('etc.', 'unlimited', 'as we go').",
                "suggestion": "Lock a closed deliverables list or move to time-and-materials billing.",
            }
        )

    dependencies: List[Dict[str, Any]] = []
    for pat, label, items in _DEPENDENCY_RULES:
        if re.search(pat, low):
            dependencies.append(
                {
                    "feature": label,
                    "implicit_needs": items,
                }
            )
    return {"contradictions": contradictions, "dependencies": dependencies}


# ---------------------------------------------------------------------------
# 7. Multi-Source Cross-File Conflict Detector
# ---------------------------------------------------------------------------
def detect_cross_file_conflicts(sources: Sequence[Dict[str, str]]) -> List[Dict[str, Any]]:
    """Detect contradictions across multiple named inputs (emails, PDFs, chats, notes)."""
    if len(sources) < 2:
        return []
    conflicts: List[Dict[str, Any]] = []
    extracted: List[Dict[str, Any]] = []
    for src in sources:
        label = src.get("label") or "Source"
        txt = src.get("text") or ""
        low = txt.lower()
        dl = parse_explicit_date(txt)
        rel_dl = re.search(r"\b(?:by\s+friday|by\s+tomorrow|next\s+week|this\s+week|asap|end\s+of\s+month)\b", low)
        bud = parse_explicit_budget(txt)
        pg = re.search(r"\b(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten)[\s\-]?page(?:s|\s+website|\s+site)?\b", low)
        pay_in = bool(re.search(r"\b(?:include|add|must\s+have|with|phase\s*1)\b[^.\n]{0,40}\b(?:payments?|stripe|razorpay|checkout)\b", low))
        pay_out = bool(re.search(r"\b(?:skip|defer|no|without|exclude|phase\s*2|later)\b[^.\n]{0,40}\b(?:payments?|stripe|razorpay|checkout)\b", low))
        host_m = re.search(r"\b(aws|vercel|netlify|gcp|azure|shopify|wordpress)\b", low)
        owner_client = bool(re.search(r"\b(?:client|we|our\s+team)\s+will\s+(?:provide|supply|write)\b", low))
        owner_builder = bool(re.search(r"\b(?:you|freelancer|agency|builder)\s+(?:will\s+)?(?:provide|supply|write)\b", low))
        extracted.append(
            {
                "label": label,
                "deadline": dl[0].isoformat() if dl else (rel_dl.group(0) if rel_dl else None),
                "deadline_quote": dl[1] if dl else (rel_dl.group(0) if rel_dl else None),
                "budget": f"{bud[1]} {bud[0]:,.0f}" if bud else None,
                "budget_quote": bud[2] if bud else None,
                "pages": pg.group(1) if pg else None,
                "pages_quote": pg.group(0) if pg else None,
                "payments": "both" if (pay_in and pay_out) else ("defer" if pay_out else ("include" if pay_in else None)),
                "host": host_m.group(1).upper() if host_m else None,
                "owner": "client" if owner_client else ("builder" if owner_builder else None),
            }
        )

    def _compare(field: str, label: str, severity: str) -> None:
        seen = [(e["label"], e[field], e.get(f"{field}_quote") or e[field]) for e in extracted if e[field]]
        uniq = {v for _, v, _ in seen}
        if len(uniq) > 1:
            conflicts.append(
                {
                    "field": field,
                    "title": f"Cross-file {label} mismatch",
                    "severity": severity,
                    "sources": [{"label": l, "value": v, "quote": q} for l, v, q in seen],
                    "resolution_prompt": f"Ask the client to confirm which {label} is authoritative across files.",
                }
            )

    _compare("deadline", "deadline", "critical")
    _compare("budget", "budget", "critical")
    _compare("pages", "page count", "high")
    _compare("payments", "payments phase", "critical")
    _compare("host", "hosting platform", "medium")
    _compare("owner", "content ownership", "high")
    return conflicts


# ---------------------------------------------------------------------------
# 8. 5-Pillar Weighted Readiness Score (0-100%)
# ---------------------------------------------------------------------------
def build_weighted_readiness(findings: Sequence[Any], alerts: Sequence[Any] = ()) -> Dict[str, Any]:
    def _get(obj: Any, attr: str, default: Any = None) -> Any:
        return getattr(obj, attr, obj.get(attr, default) if isinstance(obj, dict) else default)

    def _pillar_score(items: List[Any], fallback_if_empty: int = 40) -> int:
        if not items:
            return fallback_if_empty
        pts = 0.0
        for f in items:
            st = _get(f, "status", "missing")
            if st == "confirmed":
                pts += 1.0
            elif st == "unclear":
                pts += 0.45
        return int(round((pts / len(items)) * 100))

    scope_items = [f for f in findings if _get(f, "category") in {"feature", "constraint", "integration", "sitemap", "design"}]
    deliv_items = [f for f in findings if _get(f, "category") == "deliverable"]
    time_items = [f for f in findings if _get(f, "category") == "deadline"]
    owner_items = [f for f in findings if _get(f, "category") == "content_ownership"]
    dod_items = [f for f in findings if _get(f, "category") == "acceptance_criteria"]

    pillars = {
        "scope": {"weight": 25, "score": _pillar_score(scope_items, 45)},
        "deliverables": {"weight": 20, "score": _pillar_score(deliv_items, 20)},
        "timeline": {"weight": 20, "score": _pillar_score(time_items, 0)},
        "content_ownership": {"weight": 15, "score": _pillar_score(owner_items, 0)},
        "definition_of_done": {"weight": 20, "score": _pillar_score(dod_items, 0)},
    }
    weighted = sum(p["score"] * p["weight"] for p in pillars.values()) / 100.0
    penalty = min(15, sum(3 for a in alerts if not _get(a, "is_resolved", False) and _get(a, "severity") in {"critical", "high"}))
    total = max(0, min(100, int(round(weighted - penalty))))
    open_p1 = sum(1 for f in findings if _get(f, "priority") == "P1" and _get(f, "status") != "confirmed")
    if total >= 80 and open_p1 == 0:
        verdict = "Ready for Sign-Off"
    elif total >= 60:
        verdict = "Medium Risk — Review Gaps"
    elif total >= 40:
        verdict = "High Risk — Clarify First"
    else:
        verdict = "High Risk — Do Not Start"
    return {"total_score": total, "verdict": verdict, "pillars": pillars, "alert_penalty": penalty}


# ---------------------------------------------------------------------------
# 9. Multiple-Choice Question Generator + Tone Switcher
# ---------------------------------------------------------------------------
def build_mcq_questions(findings: Sequence[Any], project_name: str = "Project", tone: str = "email") -> Dict[str, Any]:
    mcqs: List[Dict[str, Any]] = []
    for f in findings:
        st = getattr(f, "status", None) or (f.get("status") if isinstance(f, dict) else "missing")
        if st == "confirmed":
            continue
        cat = getattr(f, "category", None) or (f.get("category") if isinstance(f, dict) else "other")
        title = getattr(f, "title", None) or (f.get("title") if isinstance(f, dict) else "Requirement")
        prio = getattr(f, "priority", None) or (f.get("priority") if isinstance(f, dict) else "P2")
        quote = getattr(f, "evidence_quote", None) or (f.get("evidence_quote") if isinstance(f, dict) else None)

        if cat == "deadline":
            q = f"What exact target launch date should we lock in instead of '{quote or 'ASAP'}'?"
            opts = ["A) Fixed date in 2–3 weeks (narrow MVP)", "B) Flexible date in 4–6 weeks (full scope)", "C) Hard external date (I'll reply with YYYY-MM-DD)"]
        elif cat == "content_ownership":
            q = "Who will supply and approve final copy, images, and brand assets?"
            opts = ["A) Client team supplies all final copy & assets", "B) Builder writes/sources assets (add-on)", "C) Split: client sends raw notes, builder polishes"]
        elif cat == "budget":
            q = "What budget range works best so we tailor scope accurately?"
            opts = ["A) Lean MVP tier (core essentials only)", "B) Standard production tier (full agreed scope)", "C) Specific cap (I'll share exact number + currency)"]
        elif cat == "design":
            q = f"Which visual direction best matches '{quote or 'your style'}'?"
            opts = ["A) Minimal editorial / light theme", "B) Bold modern / dark studio theme", "C) I'll share 2–3 reference links"]
        elif cat == "acceptance_criteria":
            q = "How should we confirm the project is complete at handover?"
            opts = ["A) Deployed live + passes agreed QA checklist on mobile/desktop", "B) Staging UAT sign-off + 2 revision rounds max", "C) Custom KPI/criteria (I'll reply below)"]
        elif cat == "feature" and getattr(f, "is_scope_deferred", False):
            q = f"Should '{title}' be inside Phase 1 or parked in Phase 2?"
            opts = ["A) Include in Phase 1 (adjust quote & timeline)", "B) Defer to Phase 2 backlog (keep Phase 1 lean)", "C) Link out to an existing tool for now"]
        else:
            q = f"Please confirm exact expectations for '{title}'."
            opts = ["A) Include basic/standard version in Phase 1", "B) Defer to Phase 2", "C) I'll specify custom requirements below"]

        mcqs.append({"priority": prio, "title": title, "question": q, "options": opts, "category": cat})

    mcqs.sort(key=lambda x: {"P1": 1, "P2": 2, "P3": 3}.get(x["priority"], 2))
    lines: List[str] = []
    if tone == "whatsapp":
        lines.append(f"Hey! Quick A/B/C check for *{project_name}* before we start (just reply like 1A, 2B):")
        for idx, m in enumerate(mcqs[:8], 1):
            lines.append(f"\n*{idx}. [{m['priority']}] {m['title']}*\n{m['question']}\n" + "\n".join(m["options"]))
    elif tone == "slack":
        lines.append(f"*BriefReady Clarification Check — {project_name}* (reply in thread with codes like `1A, 2B`)")
        for idx, m in enumerate(mcqs[:8], 1):
            lines.append(f"\n*[{m['priority']}] {idx}. {m['title']}* — {m['question']}\n> " + "\n> ".join(m["options"]))
    else:
        lines.append(f"Subject: Quick scope check before kicking off {project_name}\n\nHi,\n\nTo lock scope, timeline, and budget accurately, could you pick an option below (e.g., 1A, 2B)?")
        for idx, m in enumerate(mcqs[:10], 1):
            lines.append(f"\n{idx}. [{m['priority']}] {m['title']}\n   {m['question']}\n   " + "\n   ".join(m["options"]))
        lines.append("\nThanks so much — once confirmed, I'll send the locked brief for sign-off!")

    return {"tone": tone, "items": mcqs, "formatted_message": "\n".join(lines)}


# ---------------------------------------------------------------------------
# 10. Out-of-Scope, Testable DoD & Dependency-Aware Milestones
# ---------------------------------------------------------------------------
def build_out_of_scope(findings: Sequence[Any]) -> List[Dict[str, Any]]:
    out: List[Dict[str, Any]] = []
    for f in findings:
        st = getattr(f, "status", None) or (f.get("status") if isinstance(f, dict) else "")
        ph = getattr(f, "phase", None) or (f.get("phase") if isinstance(f, dict) else "phase_1")
        is_def = bool(getattr(f, "is_scope_deferred", False) or (f.get("is_scope_deferred") if isinstance(f, dict) else False))
        if st in {"missing", "unclear"} or ph == "phase_2" or is_def:
            out.append(
                {
                    "title": getattr(f, "title", None) or f.get("title"),
                    "reason": "Deferred to Phase 2" if ph == "phase_2" else f"Pending confirmation ({st})",
                    "priority": getattr(f, "priority", None) or f.get("priority", "P2"),
                }
            )
    return out


def build_testable_dod(findings: Sequence[Any]) -> List[Dict[str, Any]]:
    criteria: List[Dict[str, Any]] = []
    for f in findings:
        st = getattr(f, "status", None) or (f.get("status") if isinstance(f, dict) else "")
        ph = getattr(f, "phase", None) or (f.get("phase") if isinstance(f, dict) else "phase_1")
        cat = getattr(f, "category", None) or (f.get("category") if isinstance(f, dict) else "")
        title = getattr(f, "title", None) or (f.get("title") if isinstance(f, dict) else "")
        if st != "confirmed" or ph != "phase_1":
            continue
        if cat not in {"deliverable", "feature", "integration", "acceptance_criteria"}:
            continue
        low = title.lower()
        if "login" in low:
            check = f"{title}: Valid credentials sign in, invalid credentials show error, logout clears session."
        elif "payment" in low or "checkout" in low:
            check = f"{title}: Test transaction completes end-to-end, failure state handled, confirmation receipt generated."
        elif "page" in low or "website" in low:
            check = f"{title}: All agreed routes return HTTP 200, responsive at 390px / 768px / 1440px, zero console errors."
        elif "admin" in low or "dashboard" in low:
            check = f"{title}: Auth-protected access, CRUD actions persist after reload, empty/error states handled."
        else:
            check = f"{title}: Deliverable matches confirmed brief quote and passes client UAT review with zero P1 bugs."
        criteria.append({"title": title, "pass_fail_check": check, "passed": False})
    if not criteria:
        criteria.append(
            {
                "title": "Baseline handover",
                "pass_fail_check": "All confirmed Phase 1 deliverables deployed, accessible on agreed URL/format, with client sign-off recorded.",
                "passed": False,
            }
        )
    return criteria


def build_milestone_draft(findings: Sequence[Any], target_deadline: Optional[date] = None) -> List[Dict[str, Any]]:
    confirmed_p1 = [
        getattr(f, "title", None) or f.get("title")
        for f in findings
        if (getattr(f, "status", None) or f.get("status")) == "confirmed"
        and (getattr(f, "phase", None) or f.get("phase")) == "phase_1"
        and (getattr(f, "category", None) or f.get("category")) in {"deliverable", "feature", "integration"}
    ]
    deferred = [
        getattr(f, "title", None) or f.get("title")
        for f in findings
        if (getattr(f, "phase", None) or f.get("phase")) == "phase_2"
        or (getattr(f, "is_scope_deferred", False) or (f.get("is_scope_deferred") if isinstance(f, dict) else False))
    ]
    today = date.today()
    span = max(14, (target_deadline - today).days) if (target_deadline and target_deadline > today) else 21
    d1 = (today + timedelta(days=max(2, int(span * 0.2)))).isoformat()
    d2 = (today + timedelta(days=max(6, int(span * 0.7)))).isoformat()
    d3 = (today + timedelta(days=span)).isoformat()
    phases = [
        {
            "phase": "Phase 0 · Kickoff & Asset Gate",
            "target_date": d1,
            "deliverables": ["Sign locked brief & review rules", "Architecture & wireframe confirmation"],
            "client_dependency": "Client delivers logo, final copy, brand guidelines, and account access before Phase 1 starts.",
        },
        {
            "phase": "Phase 1 · Core Build",
            "target_date": d2,
            "deliverables": confirmed_p1[:8] or ["Confirmed Phase 1 deliverables (TBD)"],
            "client_dependency": "Milestone review & consolidated feedback within 2 business days of staging link.",
        },
        {
            "phase": "Phase 2 · QA & Launch Handover",
            "target_date": d3,
            "deliverables": ["Pass/fail Definition of Done QA", "Production deploy & handover notes"],
            "client_dependency": "Final sign-off approval and final milestone settlement.",
        },
    ]
    if deferred:
        phases.append(
            {
                "phase": "Future Backlog (Out of Phase 1)",
                "target_date": "TBD (Separate Change Order)",
                "deliverables": deferred[:6],
                "client_dependency": "Requires separate quote & timeline approval.",
            }
        )
    return phases


# ---------------------------------------------------------------------------
# 11. Post-Approval Change Request ("Quick Favor") Detector
# ---------------------------------------------------------------------------
_CR_FEATURE_MAP = (
    (r"\b(?:dark\s+mode|theme\s+toggle)\b", "Dark mode / theme toggle", "Small (0.5–1 day)"),
    (r"\b(?:sms|whatsapp\s+alerts?|push\s+notifications?)\b", "SMS / WhatsApp / Push alerts", "Medium (2–3 days)"),
    (r"\b(?:payments?|stripe|razorpay|checkout|subscriptions?)\b", "Payments / Checkout integration", "Large (4–7 days)"),
    (r"\b(?:admin\s+dashboard|admin\s+panel|reporting|analytics)\b", "Admin / Analytics dashboard", "Large (4–6 days)"),
    (r"\b(?:multi[\s\-]?language|hindi|spanish|french|translation)\b", "Multi-language localization", "Medium (2–4 days)"),
    (r"\b(?:mobile\s+app|ios|android)\b", "Mobile app support", "X-Large (2–4 weeks)"),
    (r"\b(?:chat|live\s+support|ai\s+chatbot)\b", "Live chat / AI assistant", "Large (4–7 days)"),
    (r"\b(?:blog|cms)\b", "Blog / CMS system", "Medium (2–4 days)"),
    (r"\b(?:excel|google\s+sheets|crm\s+sync|hubspot|zapier)\b", "Third-party data sync", "Medium (2–4 days)"),
    (r"\b(?:seo|schema|sitemap)\b", "Advanced SEO setup", "Small (1 day)"),
    (r"\b(?:export|pdf\s+report|csv)\b", "Export / PDF reporting", "Small (1–2 days)"),
)


def detect_change_request(locked_text: str, new_message: str, project_name: str = "Project") -> Dict[str, Any]:
    """Compare a post-approval 'quick favor' message against a locked brief."""
    base_low = (locked_text or "").lower()
    msg_low = (new_message or "").lower()
    additions: List[Dict[str, str]] = []
    for pat, label, effort in _CR_FEATURE_MAP:
        m = re.search(pat, msg_low, re.IGNORECASE)
        if not m:
            continue
        base_m = re.search(pat, base_low, re.IGNORECASE)
        # If the locked brief explicitly deferred or excluded this feature, requesting it now IS out of Phase 1 scope.
        explicitly_excluded = False
        if base_m:
            ctx_win = base_low[max(0, base_m.start() - 40):min(len(base_low), base_m.end() + 40)]
            explicitly_excluded = bool(re.search(r"\b(?:defer|no|without|exclude|skip|phase\s*2|later|out\s+of\s+scope|not\s+included)\b", ctx_win))
        if not base_m or explicitly_excluded:
            additions.append({"feature": label, "quote": m.group(0), "rough_effort": effort, "classification": "OUT OF ORIGINAL SCOPE"})

    # Also catch explicit "can you also add X" even if not in predefined map.
    generic = re.findall(r"\b(?:also\s+add|quick\s+favor[,:]?\s*(?:can\s+you)?\s*(?:add|include)?|can\s+you\s+also|while\s+you're\s+at\s+it[,:]?)\s*([^.?!\n]{4,80})", new_message or "", re.IGNORECASE)
    if generic and not additions:
        for g in generic[:3]:
            additions.append({"feature": g.strip(), "quote": g.strip(), "rough_effort": "Estimate required", "classification": "OUT OF ORIGINAL SCOPE"})

    is_out_of_scope = len(additions) > 0
    feat_list = ", ".join(a["feature"] for a in additions) if additions else "requested update"
    draft_email = (
        f"Hi,\n\nThanks for sending this over! I checked our locked brief for {project_name}, and "
        f"{feat_list} wasn't included in the original Phase 1 scope.\n\n"
        f"We can handle this two ways:\n"
        f"A) Add it via a quick change order (I'll confirm exact added time & cost before starting)\n"
        f"B) Keep our current launch date locked and queue {feat_list} for Phase 2\n\n"
        f"Let me know which option you prefer!"
        if is_out_of_scope
        else f"Hi,\n\nThis looks aligned with our locked brief for {project_name}. I'll keep it tracked under Phase 1."
    )
    draft_wa = (
        f"Hey! Checked our locked brief for *{project_name}* — *{feat_list}* is outside the original Phase 1 scope. Happy to do it! Would you like to: A) Add a quick change order now, or B) Queue it for Phase 2 so our launch date stays safe?"
        if is_out_of_scope
        else f"Looks good! That matches our locked brief for *{project_name}*."
    )
    return {
        "is_out_of_scope": is_out_of_scope,
        "additions": additions,
        "draft_replies": {"email": draft_email, "whatsapp": draft_wa, "slack": draft_wa.replace("*", "")},
    }


# ---------------------------------------------------------------------------
# 12. Local Timestamp Citation Parser + Language Detector
# ---------------------------------------------------------------------------
_TIMESTAMP_RE = re.compile(r"\[(\d{1,2}:\d{2})(?:\s*[–\-]\s*(\d{1,2}:\d{2}))?\]")


def _mmss_to_sec(s: str) -> int:
    parts = s.split(":")
    return int(parts[0]) * 60 + int(parts[1])


def extract_timestamp_citations(text: str) -> List[Dict[str, Any]]:
    out: List[Dict[str, Any]] = []
    for m in _TIMESTAMP_RE.finditer(text or ""):
        start_s = _mmss_to_sec(m.group(1))
        end_s = _mmss_to_sec(m.group(2)) if m.group(2) else start_s + 10
        out.append({"label": m.group(0), "start_sec": start_s, "end_sec": end_s})
    return out


def detect_language_local(text: str) -> str:
    t = text or ""
    if re.search(r"[\u0B00-\u0B7F]", t):
        return "Odia (ଓଡ଼ିଆ)"
    if re.search(r"[\u0900-\u097F]", t):
        if any(w in t for w in ("आहे", "नाही", "माझ्या", "तुम्ही", "पाहिजे", "आम्हाला")):
            return "Marathi (मराठी)"
        return "Hindi (हिन्दी)"
    if re.search(r"[\u0A80-\u0AFF]", t):
        return "Gujarati (ગુજરાતી)"
    if re.search(r"[\u0A00-\u0A7F]", t):
        return "Punjabi (ਪੰਜਾਬੀ)"
    if re.search(r"[\u0C80-\u0CFF]", t):
        return "Kannada (ಕನ್ನಡ)"
    if re.search(r"[\u0D00-\u0D7F]", t):
        return "Malayalam (മലയാളം)"
    if re.search(r"[\u0980-\u09FF]", t):
        if any(ch in t for ch in ("\u09F0", "\u09F1")):
            return "Assamese (অসমীয়া)"
        return "Bengali (বাংলা)"
    if re.search(r"[\u0B80-\u0BFF]", t):
        return "Tamil (தமிழ்)"
    if re.search(r"[\u0C00-\u0C7F]", t):
        return "Telugu (తెలుగు)"
    if re.search(r"[\u0600-\u06FF]", t):
        if any(ch in t for ch in ("ں", "ے", "ٹ", "ڈ", "ڑ", "ھ", "پ", "چ", "ژ", "گ")):
            return "Urdu (اردو)"
        return "Arabic (العربية)"
    if re.search(r"[\u3040-\u30FF]", t):
        return "Japanese (日本語)"
    if re.search(r"[\uAC00-\uD7AF]", t):
        return "Korean (한국어)"
    if re.search(r"[\u4E00-\u9FFF]", t):
        return "Chinese (中文)"
    low = f" {t.lower()} "
    if sum(1 for w in (" mote ", " mu ", " chahuchi ", " darkar ", " karibaku ", " banei ", " tanka ", " baje ", " jaldi ", " bhala ", " apana ", " heba ", " achhi ", " sahita ") if w in low) >= 2:
        return "Odlish (Odia + English)"
    if sum(1 for w in (" hai ", " chahiye ", " bhai ", " karo ", " yaar ", " jaldi ", " hoga ", " banao ", " aur ", " nahi ", " matlab ", " paisa ", " kitna ", " ekdum ", " baad ") if w in low) >= 2:
        return "Hinglish (Hindi + English)"
    if sum(1 for w in (" hola ", " necesito ", " página ", " presupuesto ", " gracias ", " para ", " quiero ") if w in low) >= 2:
        return "Spanish"
    if sum(1 for w in (" bonjour ", " besoin ", " budget ", " merci ", " livraison ", " avec ", " site ") if w in low) >= 2:
        return "French"
    if sum(1 for w in (" hallo ", " brauche ", " bitte ", " danke ", " termin ", " seite ", " wir ") if w in low) >= 2:
        return "German"
    if sum(1 for w in (" olá ", " preciso ", " orçamento ", " obrigado ", " prazo ") if w in low) >= 2:
        return "Portuguese"
    return "English"


LANGUAGE_NAME_TO_ISO: Dict[str, str] = {
    "english": "en",
    "odia": "or",
    "oriya": "or",
    "ଓଡ଼ିଆ": "or",
    "odlish": "or",
    "hindi": "hi",
    "हिन्दी": "hi",
    "hinglish": "hi",
    "bengali": "bn",
    "bangla": "bn",
    "বাংলা": "bn",
    "assamese": "as",
    "অসমীয়া": "as",
    "telugu": "te",
    "తెలుగు": "te",
    "tamil": "ta",
    "தமிழ்": "ta",
    "marathi": "mr",
    "मराठी": "mr",
    "gujarati": "gu",
    "ગુજરાતી": "gu",
    "kannada": "kn",
    "ಕನ್ನಡ": "kn",
    "malayalam": "ml",
    "മലയാളം": "ml",
    "punjabi": "pa",
    "ਪੰਜਾਬੀ": "pa",
    "urdu": "ur",
    "اردو": "ur",
    "spanish": "es",
    "español": "es",
    "french": "fr",
    "français": "fr",
    "german": "de",
    "deutsch": "de",
    "portuguese": "pt",
    "arabic": "ar",
    "japanese": "ja",
    "korean": "ko",
    "chinese": "zh",
}


def resolve_lang_code(label: str) -> str:
    low = (label or "english").strip().lower()
    if low in LANGUAGE_NAME_TO_ISO:
        return LANGUAGE_NAME_TO_ISO[low]
    # Check primary name before "(" first so "Odlish (Odia + English)" -> "or" and "Hinglish (Hindi + English)" -> "hi".
    primary = low.split("(", 1)[0].strip()
    if primary in LANGUAGE_NAME_TO_ISO:
        return LANGUAGE_NAME_TO_ISO[primary]
    for name, code in LANGUAGE_NAME_TO_ISO.items():
        if name != "english" and name in low:
            return code
    return "en"


# ---------------------------------------------------------------------------
# 14. Winner Flagship Engines (Oasis + SoloByte inspired)
# ---------------------------------------------------------------------------
_FESTIVAL_DATES: Tuple[Tuple[str, str, str], ...] = (
    ("diwali", "2027-10-29", "Diwali 2027 (approx. festival date)"),
    ("deepavali", "2027-10-29", "Deepavali 2027 (approx. festival date)"),
    ("ratha yatra", "2027-07-05", "Ratha Yatra 2027 (approx. Odisha festival date)"),
    ("rath yatra", "2027-07-05", "Ratha Yatra 2027 (approx. Odisha festival date)"),
    ("raja", "2027-06-15", "Raja Parba 2027 (Odisha festival, approx.)"),
    ("durga puja", "2027-10-06", "Durga Puja 2027 (approx. festival date)"),
    ("pongal", "2027-01-15", "Pongal 2027 (approx.)"),
    ("onam", "2027-09-12", "Onam 2027 (approx.)"),
    ("holi", "2027-03-22", "Holi 2027 (approx. festival date)"),
    ("christmas", "2027-12-25", "Christmas 2027"),
    ("xmas", "2027-12-25", "Christmas 2027"),
    ("new year", "2028-01-01", "New Year's Day 2028"),
    ("eid", "2027-03-10", "Eid al-Fitr 2027 (approx. lunar date)"),
    ("navratri", "2027-10-01", "Navratri 2027 start (approx.)"),
    ("ganesh chaturthi", "2027-09-04", "Ganesh Chaturthi 2027 (approx.)"),
    ("black friday", "2027-11-26", "Black Friday 2027"),
)


def resolve_relative_and_festival_dates(text: str, today: Optional[date] = None) -> List[Dict[str, Any]]:
    base = today or date.today()
    low = (text or "").lower()
    out: List[Dict[str, Any]] = []
    for kw, iso, note in _FESTIVAL_DATES:
        if kw in low:
            out.append({"phrase": kw.title(), "resolved_iso": iso, "kind": "festival", "note": note, "needs_confirmation": True})
    m_rel = re.search(r"\bin\s+(\d{1,2})\s+(day|days|week|weeks|month|months)\b", low)
    if m_rel:
        n = int(m_rel.group(1))
        unit = m_rel.group(2)
        delta = n if "day" in unit else (n * 7 if "week" in unit else n * 30)
        resolved = (base + timedelta(days=delta)).isoformat()
        out.append({"phrase": m_rel.group(0), "resolved_iso": resolved, "kind": "relative", "note": f"Computed from {base.isoformat()}", "needs_confirmation": True})
    if "by friday" in low or "next friday" in low:
        days_ahead = (4 - base.weekday()) % 7
        if days_ahead == 0 or "next friday" in low:
            days_ahead += 7
        out.append({"phrase": "Next Friday" if "next friday" in low else "By Friday", "resolved_iso": (base + timedelta(days=days_ahead)).isoformat(), "kind": "relative", "note": "Next upcoming Friday — confirm exact calendar date.", "needs_confirmation": True})
    if "end of month" in low or "end of the month" in low:
        nxt = date(base.year + (1 if base.month == 12 else 0), 1 if base.month == 12 else base.month + 1, 1) - timedelta(days=1)
        out.append({"phrase": "End of month", "resolved_iso": nxt.isoformat(), "kind": "relative", "note": "Last calendar day of current month.", "needs_confirmation": True})
    return out


_LIKE_X_DIMENSIONS = (
    ("Look & Feel", "Visual layout, colors, typography & vibe only"),
    ("Core Features", "Specific functional flows (login, booking, feed, checkout)"),
    ("User Workflow", "Onboarding, steps per action & navigation structure"),
    ("Scale & Infra", "Real-time updates, multi-region performance & mobile apps"),
    ("Business Model", "Commissions, subscriptions, payouts, or two-sided marketplace"),
)


def deconstruct_like_references(text: str) -> List[Dict[str, Any]]:
    hits: List[Dict[str, Any]] = []
    for m in re.finditer(r"\b(?:like|similar\s+to|inspired\s+by)\s+([A-Z]?[a-zA-Z0-9.\-]{2,24})", text or "", re.IGNORECASE):
        ref = m.group(1).strip(".,;:")
        if ref.lower() in {"this", "that", "it", "the", "a", "an", "to", "you", "we", "me", "my", "our", "them", "above", "before", "later", "possible", "adding", "having", "more", "fast", "good", "nice", "real", "some", "very", "just"}:
            continue
        hits.append({
            "phrase": m.group(0).strip(),
            "reference": ref,
            "dimensions": [{"name": k, "meaning": v} for k, v in _LIKE_X_DIMENSIONS],
            "question": f"When you say '{m.group(0).strip()}', which layers do you actually need — visual style only, or specific workflows/features too?",
        })
    return hits


def simulate_four_readers(phrase: str) -> Dict[str, Any]:
    """Deterministic 4-Reader Gap Simulator exposing divergent interpretations."""
    low = (phrase or "").lower()
    if any(w in low for w in ("modern", "clean", "sleek", "premium", "ekdum", "aesthetic")):
        readings = [
            {"reader": "Optimistic Client", "reading": "Award-winning editorial site with custom animations & luxury typography."},
            {"reader": "Pragmatic Builder", "reading": "Clean responsive template with standard Tailwind spacing & brand colors."},
            {"reader": "Budget Stakeholder", "reading": "Minimal low-cost layout reusing existing logo/photos with zero custom art."},
            {"reader": "Literal Reviewer", "reading": "No measurable standard — 'modern' cannot be objectively pass/fail tested."},
        ]
        split = "4-way split (Unclear)"
    elif any(w in low for w in ("simple", "basic", "easy", "chota", "quick")):
        readings = [
            {"reader": "Optimistic Client", "reading": "Simple to *use* — still includes login, admin panel, payments & mobile polish."},
            {"reader": "Pragmatic Builder", "reading": "1–3 static brochure pages with a single contact form."},
            {"reader": "Budget Stakeholder", "reading": "Low-hour MVP deliverable capped under a strict sprint budget."},
            {"reader": "Literal Reviewer", "reading": "Undefined boundary — missing page count, integrations, and role limits."},
        ]
        split = "4-way split (High Creep Risk)"
    elif any(w in low for w in ("soon", "asap", "fast", "jaldi", "quickly", "urgent")):
        readings = [
            {"reader": "Optimistic Client", "reading": "Live within 3–5 business days."},
            {"reader": "Pragmatic Builder", "reading": "2–4 weeks after receiving all final copy & brand assets."},
            {"reader": "Budget Stakeholder", "reading": "Fastest option with no rush-fee surcharge."},
            {"reader": "Literal Reviewer", "reading": "No calendar date — impossible to plan milestones or SLA."},
        ]
        split = "4-way split (Deadline Missing)"
    else:
        readings = [
            {"reader": "Optimistic Client", "reading": f"Full turnkey delivery of '{phrase}' including setup & revisions."},
            {"reader": "Pragmatic Builder", "reading": f"Standard baseline implementation of '{phrase}' pending exact specs."},
            {"reader": "Budget Stakeholder", "reading": f"Leanest viable version of '{phrase}' avoiding custom infra."},
            {"reader": "Literal Reviewer", "reading": f"Exact acceptance criteria & edge cases for '{phrase}' remain unstated."},
        ]
        split = "3–1 split (Needs Clarification)"
    return {
        "phrase": phrase,
        "split_verdict": split,
        "readings": readings,
        "tappable_options": [f"{chr(65 + i)}) {r['reading']}" for i, r in enumerate(readings)],
    }


_OUTGOING_PROMISE_RX = (
    (r"\b(?:should be easy|no problem|very easy|easy peasy|done in no time|quick job)\b", "Unanchored effort promise — avoid committing before confirming hidden complexity."),
    (r"\b(?:we(?:'ll|\s+will)\s+handle\s+everything|don't worry about anything|all included)\b", "Blanket scope promise — invites unlimited free revisions and unquoted extras."),
    (r"\b(?:around\s+\d+\s+weeks?|maybe\s+next\s+week|roughly|approx\.?\s+price)\b", "Loose timeline/price wording — anchor exact assumptions, milestones & dependency gates."),
    (r"\b(?:unlimited|free\s+revisions?|whenever\s+you\s+want)\b", "Boundary gap — cap included revision rounds (e.g., 2 consolidated rounds)."),
)


def check_outgoing_reply(draft_reply: str, open_p1_titles: Sequence[str] = ()) -> Dict[str, Any]:
    """Audit a freelancer's DRAFT reply BEFORE sending it to the client."""
    warnings: List[Dict[str, str]] = []
    for pat, msg in _OUTGOING_PROMISE_RX:
        m = re.search(pat, draft_reply or "", re.IGNORECASE)
        if m:
            warnings.append({"phrase": m.group(0), "warning": msg, "severity": "high"})
    low = (draft_reply or "").lower()
    missed_p1: List[str] = []
    for title in open_p1_titles:
        tokens = [w for w in re.findall(r"[a-z]{4,}", title.lower()) if w not in {"target", "project", "client", "please"}]
        if tokens and not any(t in low for t in tokens):
            missed_p1.append(title)
    score = max(0, 100 - len(warnings) * 20 - min(40, len(missed_p1) * 12))
    return {
        "safe_to_send": len(warnings) == 0 and len(missed_p1) == 0,
        "safety_score": score,
        "risky_promises": warnings,
        "missed_p1_questions": missed_p1[:5],
    }


def build_draft_sitemap(text: str, project_type: str = "website") -> List[Dict[str, Any]]:
    low = (text or "").lower()
    std_pages = {
        "ecommerce": ["Home", "Catalog / Shop", "Product Detail", "Cart", "Checkout", "Orders / Account", "Privacy & Refund Policy"],
        "saas_mvp": ["Landing Page", "Pricing", "Login / Signup", "Dashboard", "Settings / Billing", "Admin Panel"],
        "web_app": ["Home", "Login", "Main Workspace", "Dashboard", "Settings", "Support / Contact"],
    }.get(project_type, ["Home", "About", "Services / Features", "Pricing", "Contact", "Privacy Policy / Terms"])
    alias = {"Catalog / Shop": ["catalog", "shop", "products", "menu"], "Services / Features": ["services", "features"], "Privacy Policy / Terms": ["privacy", "terms", "legal"], "Pricing": ["pricing", "plans"], "Login / Signup": ["login", "signup", "auth"], "Cart": ["cart"], "Checkout": ["checkout", "payment"], "Dashboard": ["dashboard"], "Admin Panel": ["admin"]}
    out: List[Dict[str, Any]] = []
    for page in std_pages:
        kws = alias.get(page, [page.split()[0].lower()])
        confirmed = any(k in low for k in kws)
        out.append({"page": page, "status": "confirmed" if confirmed else "unmentioned"})
    return out



# ---------------------------------------------------------------------------
# 13. Cryptographic Lock Hash & Real Binary PDF Generator
# ---------------------------------------------------------------------------
def compute_lock_hash(payload: Dict[str, Any]) -> str:
    canonical = json.dumps(payload, sort_keys=True, default=str, ensure_ascii=False)
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def build_signoff_pdf_bytes(project_payload: Dict[str, Any]) -> bytes:
    """Render a clean client-ready Sign-Off Sheet PDF using PyMuPDF."""
    try:
        import pymupdf as fitz  # type: ignore
    except ImportError:
        import fitz  # type: ignore

    doc = fitz.open()
    page = doc.new_page(width=595, height=842)  # A4
    margin = 44
    y = 48

    def _new_page_if_needed(needed: float = 40) -> None:
        nonlocal page, y
        if y + needed > 790:
            page = doc.new_page(width=595, height=842)
            y = 48

    def _write_line(txt: str, size: float = 10, bold: bool = False, color=(0.07, 0.1, 0.15), indent: float = 0, gap: float = 4) -> None:
        nonlocal y
        fontname = "helv" if not bold else "hebo"
        max_w = 595 - margin * 2 - indent
        words = (txt or "").split()
        if not words:
            y += gap
            return
        cur = ""
        lines_out: List[str] = []
        for w in words:
            test = (cur + " " + w).strip()
            if fitz.get_text_length(test, fontname=fontname, fontsize=size) <= max_w:
                cur = test
            else:
                if cur:
                    lines_out.append(cur)
                cur = w
        if cur:
            lines_out.append(cur)
        for ln in lines_out:
            _new_page_if_needed(size + 6)
            page.insert_text((margin + indent, y), ln, fontsize=size, fontname=fontname, color=color)
            y += size + 4.5
        y += gap

    # Header bar
    page.draw_rect(fitz.Rect(0, 0, 595, 86), fill=(0.05, 0.08, 0.15))
    page.insert_text((margin, 38), "BRIEFREADY — CLIENT SIGN-OFF SHEET", fontsize=11, fontname="hebo", color=(1.0, 0.42, 0.29))
    page.insert_text((margin, 62), str(project_payload.get("name") or "Project Brief")[:56], fontsize=18, fontname="hebo", color=(1, 1, 1))
    y = 112
    # Detect non-Latin scripts (e.g. Odia / Devanagari / Tamil / Bengali) since built-in PDF Helvetica lacks Indic glyphs.
    has_non_latin = bool(re.search(r"[^\x00-\x7F₹€£•—–’‘“”]", json.dumps(project_payload, ensure_ascii=False)))
    if has_non_latin:
        _write_line(
            "Note: This brief contains Indic/non-Latin characters (e.g. Odia/Hindi). For native script shaping, use the browser 'Print / Save PDF' option in BriefReady.",
            size=8.4, color=(0.78, 0.18, 0.07), gap=6
        )

    meta = (
        f"Client: {project_payload.get('client_name') or 'Unconfirmed'}   |   "
        f"Type: {project_payload.get('project_type') or 'general'}   |   "
        f"Version: v{project_payload.get('version_number') or 1}   |   "
        f"Readiness: {project_payload.get('readiness_score', 0)}/100 ({project_payload.get('verdict', 'Review')})"
    )
    _write_line(meta, size=9.5, color=(0.25, 0.32, 0.42), gap=8)
    _write_line(f"Target Deadline: {project_payload.get('target_deadline') or 'Pending Confirmation'}   |   Budget: {project_payload.get('budget_label') or 'Pending Confirmation'}   |   Content Owner: {project_payload.get('content_owner') or 'Pending Confirmation'}", size=9.5, color=(0.15, 0.2, 0.28), gap=10)

    def _section(title: str) -> None:
        nonlocal y
        _new_page_if_needed(36)
        page.draw_line(fitz.Point(margin, y), fitz.Point(595 - margin, y), color=(0.82, 0.85, 0.9), width=0.8)
        y += 16
        _write_line(title, size=11.5, bold=True, color=(0.78, 0.18, 0.07), gap=6)

    _section("1. CONFIRMED SCOPE (EVIDENCE-BACKED ONLY)")
    confirmed = project_payload.get("confirmed_items") or []
    if confirmed:
        for item in confirmed:
            q = f' — "{item.get("quote")}"' if item.get("quote") else ""
            prov = " [Edited by You]" if item.get("edited_by_you") else " [Verified Quote]"
            _write_line(f"• {item.get('title')}: {item.get('description', '')}{q}{prov}", size=9.5, indent=6, gap=3)
    else:
        _write_line("• No confirmed Phase 1 requirements yet. Resolve open clarifications before kickoff.", size=9.5, indent=6, gap=4)

    _section("2. NOT INCLUDED YET (EXPLICITLY OUT OF SCOPE)")
    oos = project_payload.get("out_of_scope") or []
    if oos:
        for item in oos:
            _write_line(f"• [{item.get('priority', 'P2')}] {item.get('title')} — {item.get('reason')}", size=9.5, indent=6, gap=2.5)
    else:
        _write_line("• None.", size=9.5, indent=6, gap=3)

    _section("3. TESTABLE DEFINITION OF DONE")
    dod = project_payload.get("definition_of_done") or []
    for item in dod[:12]:
        _write_line(f"[ ] {item.get('pass_fail_check')}", size=9.2, indent=6, gap=2.5)

    _section("4. DEPENDENCY-AWARE MILESTONES")
    for m in project_payload.get("milestones") or []:
        _write_line(f"{m.get('phase')}  (Target: {m.get('target_date')})", size=9.5, bold=True, indent=6, gap=1)
        _write_line(f"Client Gate: {m.get('client_dependency')}", size=8.8, color=(0.3, 0.36, 0.45), indent=14, gap=4)

    _section("5. SIGN-OFF & LOCK SEAL")
    lock_hash = project_payload.get("lock_hash") or compute_lock_hash(project_payload)
    _write_line(f"SHA-256 Brief Seal: {lock_hash}", size=8.0, color=(0.3, 0.36, 0.45), gap=14)
    _new_page_if_needed(64)
    _write_line("Client Signature: _____________________________    Date: _______________", size=9.8, gap=14)
    _write_line("Builder Signature: ____________________________    Date: _______________", size=9.8, gap=10)
    _write_line("Note: Strict factual brief only. AI advisory suggestions are excluded from this sign-off sheet.", size=8.2, color=(0.4, 0.45, 0.52))

    return doc.tobytes()
