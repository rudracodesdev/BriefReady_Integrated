from __future__ import annotations

from dataclasses import dataclass
from typing import Tuple


@dataclass(frozen=True)
class VagueTermRule:
    term: str
    pattern: str
    category: str
    severity: str  # low | medium | high
    is_hedge: bool
    suggestion: str


# Categorised vague, subjective, relative, and hedging language dictionary.
VAGUE_TERM_RULES: Tuple[VagueTermRule, ...] = (
    # Subjective design & UX words
    VagueTermRule("modern", r"\bmodern\b", "design", "medium", False, "Ask for 2–3 reference sites, visual mood, typography, and brand colors."),
    VagueTermRule("clean", r"\bclean\b", "design", "low", False, "Define layout density, whitespace expectations, and reference examples."),
    VagueTermRule("sleek", r"\bsleek\b", "design", "low", False, "Specify aesthetic style, dark/light preference, and animation level."),
    VagueTermRule("minimal", r"\bminimal(?:ist)?\b", "design", "low", False, "Clarify mandatory sections vs. features intentionally omitted."),
    VagueTermRule("professional", r"\bprofessional\b", "design", "low", False, "Share brand guidelines or target-industry benchmark sites."),
    VagueTermRule("intuitive", r"\bintuitive\b", "ux", "medium", False, "Define key user flows and usability acceptance criteria."),
    VagueTermRule("user-friendly", r"\buser[\s-]?friendly\b", "ux", "medium", False, "Translate into concrete accessibility, navigation, and onboarding requirements."),
    VagueTermRule("premium", r"\bpremium\b", "design", "medium", False, "Specify visual polish expectations, custom graphics, and budget impact."),
    VagueTermRule("eye-catching", r"\beye[\s-]?catching\b", "design", "low", False, "Request visual references or hero-section examples."),
    VagueTermRule("attractive", r"\battractive\b", "design", "low", False, "Ask for brand colors, imagery style, and liked websites."),
    VagueTermRule("similar to", r"\bsimilar to\b", "design", "medium", False, "List exactly which workflows/features match the reference and what differs."),
    VagueTermRule("like uber", r"\blike\s+(?:uber|airbnb|amazon|netflix|spotify|instagram)\b", "scope", "high", False, "Break down the exact core MVP features instead of relying on a marketplace analogy."),
    # Relative / unanchored deadlines
    VagueTermRule("quickly", r"\bquickly\b", "deadline", "high", False, "Request an exact calendar launch date and milestone review dates."),
    VagueTermRule("asap", r"\basap\b|\bas soon as possible\b", "deadline", "high", False, "Confirm a concrete target delivery date and hard external deadline."),
    VagueTermRule("soon", r"\bsoon\b", "deadline", "high", False, "Ask for a firm deadline or target week/month."),
    VagueTermRule("fast", r"\b(?:finish|deliver|build|launch|need\s+it)\s+fast\b", "deadline", "high", False, "Clarify exact delivery date rather than relative speed."),
    VagueTermRule("urgent", r"\burgent(?:ly)?\b", "deadline", "high", False, "Confirm target launch date, rush-fee approval, and phased scope options."),
    VagueTermRule("rush", r"\brush(?:ed)?\b", "deadline", "high", False, "Define hard deadline and which features can slip to Phase 2."),
    VagueTermRule("immediately", r"\bimmediately\b", "deadline", "high", False, "Set an explicit kickoff date and first-milestone date."),
    VagueTermRule("next week", r"\bnext week\b", "deadline", "medium", False, "Confirm the exact date and timezone for delivery."),
    VagueTermRule("end of month", r"\bend of (?:the )?month\b", "deadline", "medium", False, "Convert to an explicit calendar date."),
    # Budget / pricing ambiguity
    VagueTermRule("cheap", r"\bcheap(?:ly)?\b", "budget", "high", False, "Request a numeric budget range and acceptable scope trade-offs."),
    VagueTermRule("reasonable", r"\breasonable\s+(?:price|budget|cost|rate)\b", "budget", "medium", False, "Confirm an explicit budget range and payment milestones."),
    VagueTermRule("low budget", r"\blow[\s-]?budget\b", "budget", "high", False, "Set a hard budget ceiling and prioritize must-have features."),
    VagueTermRule("affordable", r"\baffordable\b", "budget", "medium", False, "Request a concrete numeric budget range."),
    VagueTermRule("flexible", r"\bflexible\b", "constraint", "medium", False, "Ask whether scope, deadline, or budget is flexible and set bounds."),
    # Hedging / deferred scope phrases
    VagueTermRule("may add later", r"\bmay\s+(?:add|need|include|want)\b[^.!?\n]{0,60}\blater\b", "scope", "high", True, "Confirm whether this item belongs in Phase 1 or is explicitly deferred to Phase 2."),
    VagueTermRule("might add", r"\bmight\s+(?:add|need|include|want)\b", "scope", "high", True, "Clarify Phase 1 inclusion vs. backlog deferral."),
    VagueTermRule("maybe", r"\bmaybe\b", "scope", "medium", True, "Convert tentative feature into confirmed in-scope or explicit out-of-scope."),
    VagueTermRule("possibly", r"\bpossibly\b", "scope", "medium", True, "Decide whether this requirement is required for kickoff."),
    VagueTermRule("probably", r"\bprobably\b", "scope", "medium", True, "Seek explicit confirmation before committing estimate."),
    VagueTermRule("nice to have", r"\bnice[\s-]?to[\s-]?have\b", "scope", "medium", True, "Separate nice-to-have items from core Phase 1 deliverables."),
    VagueTermRule("if possible", r"\bif possible\b", "scope", "medium", True, "Define whether this is mandatory, optional, or Phase 2."),
    VagueTermRule("eventually", r"\beventually\b", "scope", "medium", True, "Document as Phase 2 unless client requires it in Phase 1."),
    VagueTermRule("later", r"\blater\b", "scope", "medium", True, "Confirm whether Phase 2 deferral is agreed in writing."),
    # Technical / completeness ambiguity
    VagueTermRule("scalable", r"\bscalable\b", "constraint", "medium", False, "Quantify expected concurrent users, traffic, and data volume."),
    VagueTermRule("fast loading", r"\bfast(?:[\s-]?loading)?\s+(?:site|website|app|page)\b", "acceptance_criteria", "medium", False, "Define measurable performance targets (e.g., LCP < 2.5s)."),
    VagueTermRule("secure", r"\bsecure\b", "constraint", "medium", False, "Specify compliance, auth standards, encryption, or audit requirements."),
    VagueTermRule("standard features", r"\bstandard\s+(?:features|pages|setup)\b", "scope", "high", False, "Enumerate every expected page and feature explicitly."),
    VagueTermRule("etc.", r"\betc\.?\b", "scope", "high", False, "Replace open-ended 'etc.' with an explicit, closed list of items."),
    VagueTermRule("everything needed", r"\beverything\s+(?:needed|required|necessary)\b", "scope", "high", False, "Itemize deliverables so nothing is left implicit."),
    VagueTermRule("simple", r"\bsimple\b", "design", "low", False, "Clarify exact feature boundaries and page count."),
    VagueTermRule("easy to use", r"\beasy to use\b", "ux", "medium", False, "Define user roles and target usability tasks."),
    VagueTermRule("all devices", r"\ball devices\b", "acceptance_criteria", "low", False, "Specify supported browsers, OS versions, and screen breakpoints."),
)

HEDGE_MARKERS: Tuple[str, ...] = (
    "may ",
    "might ",
    "maybe",
    "possibly",
    "probably",
    "later",
    "if possible",
    "nice to have",
    "nice-to-have",
    "eventually",
    "could add",
    "thinking about",
    "not sure",
    "tbd",
    "to be decided",
    "optionally",
)
