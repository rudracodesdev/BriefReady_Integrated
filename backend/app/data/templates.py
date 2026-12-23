from __future__ import annotations

from dataclasses import dataclass
from typing import Dict, Tuple


@dataclass(frozen=True)
class ExpectedDecision:
    canonical_key: str
    category: str
    title: str
    priority: str  # P1 | P2 | P3
    description: str
    question: str
    rationale: str
    recommended_action: str


@dataclass(frozen=True)
class ProjectTemplate:
    project_type: str
    label: str
    summary: str
    expected_decisions: Tuple[ExpectedDecision, ...]
    baseline_complexity_days: int


_COMMON_DECISIONS: Dict[str, ExpectedDecision] = {
    "deadline": ExpectedDecision(
        canonical_key="gap:deadline",
        category="deadline",
        title="Target delivery deadline",
        priority="P1",
        description="No exact calendar launch date or milestone schedule was confirmed.",
        question="What is the exact target launch date (and are there any interim review milestones or hard external deadlines)?",
        rationale="Relative timelines like 'quickly' create scheduling risk and prevent reliable sprint planning.",
        recommended_action="Ask for target date",
    ),
    "content_ownership": ExpectedDecision(
        canonical_key="gap:content_ownership",
        category="content_ownership",
        title="Content & asset ownership",
        priority="P1",
        description="It is not stated who supplies final copy, images, branding assets, and legal policies.",
        question="Who will provide and approve all copy, images, logos, and legal text—your team or ours?",
        rationale="Missing content ownership is one of the most frequent causes of stalled handoffs.",
        recommended_action="Confirm content owner and asset delivery date",
    ),
    "budget": ExpectedDecision(
        canonical_key="gap:budget",
        category="budget",
        title="Budget & commercial terms",
        priority="P2",
        description="No explicit budget range, payment schedule, or change-request rate was provided.",
        question="What is your target budget range and preferred payment milestone structure?",
        rationale="Anchoring budget early prevents mismatched proposals and scope disputes.",
        recommended_action="Confirm budget range and billing milestones",
    ),
    "acceptance_criteria": ExpectedDecision(
        canonical_key="gap:acceptance_criteria",
        category="acceptance_criteria",
        title="Acceptance criteria & sign-off",
        priority="P2",
        description="No measurable criteria define when the project is considered complete and accepted.",
        question="What acceptance criteria, supported devices/browsers, and sign-off steps will mark this project complete?",
        rationale="Clear completion criteria prevent endless post-delivery revisions.",
        recommended_action="Document measurable completion criteria",
    ),
    "hosting": ExpectedDecision(
        canonical_key="gap:hosting",
        category="hosting",
        title="Hosting, domain & deployment",
        priority="P2",
        description="Deployment environment, domain ownership, SSL, and third-party account access are unstated.",
        question="Where should this be hosted, who owns the domain/cloud accounts, and will credentials be provided?",
        rationale="Deployment ownership affects setup effort, ongoing costs, and security responsibilities.",
        recommended_action="Confirm hosting provider and domain owner",
    ),
    "sitemap": ExpectedDecision(
        canonical_key="gap:sitemap",
        category="sitemap",
        title="Page breakdown & navigation",
        priority="P2",
        description="Exact page names and core sections for each page have not been listed.",
        question="Please list the exact page names (e.g., Home, About, Services, Pricing, Contact) and key sections required on each.",
        rationale="Knowing page structure avoids rework during design and frontend implementation.",
        recommended_action="Request exact list of pages and sections",
    ),
    "audience": ExpectedDecision(
        canonical_key="gap:audience",
        category="audience",
        title="Target audience & primary goal",
        priority="P3",
        description="Target user persona and primary conversion metric are not specified.",
        question="Who is the primary audience, and what is the single main action visitors should take?",
        rationale="Design, messaging, and UX prioritization depend on audience expectations.",
        recommended_action="Confirm primary audience and success metric",
    ),
    "maintenance": ExpectedDecision(
        canonical_key="gap:maintenance",
        category="maintenance",
        title="Post-launch support & maintenance",
        priority="P3",
        description="Support window, bug-fix SLA, and ongoing update ownership post-launch are unstated.",
        question="Do you need ongoing post-launch maintenance or a fixed warranty period after handover?",
        rationale="Clarifies whether support is included or billed separately.",
        recommended_action="Confirm post-launch support terms",
    ),
    "auth_roles": ExpectedDecision(
        canonical_key="gap:auth_roles",
        category="feature",
        title="User roles & permissions",
        priority="P2",
        description="Authentication roles (e.g., customer, staff, admin) and permission boundaries are unspecified.",
        question="Which user roles are needed (e.g., standard user vs. admin), and what should each role be allowed to access?",
        rationale="Role matrices directly affect database design, security rules, and effort.",
        recommended_action="Define role and permission matrix",
    ),
    "payment_provider": ExpectedDecision(
        canonical_key="gap:payment_provider",
        category="integration",
        title="Payment gateway & compliance",
        priority="P2",
        description="Preferred payment gateway, currencies, taxes, and refund workflow are not specified.",
        question="Which payment provider (e.g., Razorpay, Stripe, PayPal), currencies, and tax/invoice rules should be supported?",
        rationale="Gateway integration complexity differs significantly across providers and jurisdictions.",
        recommended_action="Confirm payment gateway and currency rules",
    ),
    "platforms": ExpectedDecision(
        canonical_key="gap:platforms",
        category="constraint",
        title="Target mobile platforms",
        priority="P1",
        description="Whether the app targets iOS, Android, or cross-platform (and app store account ownership) is unstated.",
        question="Should we target iOS, Android, or both, and who owns the Apple Developer / Google Play accounts?",
        rationale="Platform targets and store reviews strongly influence timeline and cost.",
        recommended_action="Confirm target OS platforms and store accounts",
    ),
}

PROJECT_TEMPLATES: Dict[str, ProjectTemplate] = {
    "website": ProjectTemplate(
        project_type="website",
        label="Marketing / Business Website",
        summary="Multi-page or landing website with optional login, forms, or CMS.",
        expected_decisions=(
            _COMMON_DECISIONS["deadline"],
            _COMMON_DECISIONS["content_ownership"],
            _COMMON_DECISIONS["sitemap"],
            _COMMON_DECISIONS["budget"],
            _COMMON_DECISIONS["acceptance_criteria"],
            _COMMON_DECISIONS["hosting"],
            _COMMON_DECISIONS["audience"],
            _COMMON_DECISIONS["maintenance"],
        ),
        baseline_complexity_days=14,
    ),
    "web_app": ProjectTemplate(
        project_type="web_app",
        label="Custom Web Application",
        summary="Interactive web platform with accounts, dashboards, APIs, and persistent data.",
        expected_decisions=(
            _COMMON_DECISIONS["deadline"],
            _COMMON_DECISIONS["content_ownership"],
            _COMMON_DECISIONS["auth_roles"],
            _COMMON_DECISIONS["budget"],
            _COMMON_DECISIONS["acceptance_criteria"],
            _COMMON_DECISIONS["hosting"],
            _COMMON_DECISIONS["maintenance"],
        ),
        baseline_complexity_days=28,
    ),
    "ecommerce": ProjectTemplate(
        project_type="ecommerce",
        label="E-Commerce Storefront",
        summary="Online store with catalog, cart, checkout, payments, and order management.",
        expected_decisions=(
            _COMMON_DECISIONS["deadline"],
            _COMMON_DECISIONS["content_ownership"],
            _COMMON_DECISIONS["payment_provider"],
            _COMMON_DECISIONS["budget"],
            _COMMON_DECISIONS["acceptance_criteria"],
            _COMMON_DECISIONS["hosting"],
            _COMMON_DECISIONS["maintenance"],
        ),
        baseline_complexity_days=30,
    ),
    "mobile_app": ProjectTemplate(
        project_type="mobile_app",
        label="Mobile Application",
        summary="iOS/Android application with API integration and store deployment.",
        expected_decisions=(
            _COMMON_DECISIONS["deadline"],
            _COMMON_DECISIONS["platforms"],
            _COMMON_DECISIONS["content_ownership"],
            _COMMON_DECISIONS["auth_roles"],
            _COMMON_DECISIONS["budget"],
            _COMMON_DECISIONS["acceptance_criteria"],
            _COMMON_DECISIONS["maintenance"],
        ),
        baseline_complexity_days=40,
    ),
    "saas_mvp": ProjectTemplate(
        project_type="saas_mvp",
        label="SaaS MVP",
        summary="Minimum viable multi-tenant SaaS product with onboarding, billing, and dashboard.",
        expected_decisions=(
            _COMMON_DECISIONS["deadline"],
            _COMMON_DECISIONS["auth_roles"],
            _COMMON_DECISIONS["payment_provider"],
            _COMMON_DECISIONS["content_ownership"],
            _COMMON_DECISIONS["budget"],
            _COMMON_DECISIONS["acceptance_criteria"],
            _COMMON_DECISIONS["hosting"],
        ),
        baseline_complexity_days=35,
    ),
    "general": ProjectTemplate(
        project_type="general",
        label="General Software Project",
        summary="Flexible project template for custom software, integrations, or consulting scopes.",
        expected_decisions=(
            _COMMON_DECISIONS["deadline"],
            _COMMON_DECISIONS["content_ownership"],
            _COMMON_DECISIONS["budget"],
            _COMMON_DECISIONS["acceptance_criteria"],
            _COMMON_DECISIONS["hosting"],
            _COMMON_DECISIONS["maintenance"],
        ),
        baseline_complexity_days=21,
    ),
}


def get_template(project_type: str) -> ProjectTemplate:
    return PROJECT_TEMPLATES.get(project_type, PROJECT_TEMPLATES["general"])
