from __future__ import annotations

from typing import Any, Dict, List

SAMPLE_REQUESTS: List[Dict[str, Any]] = [
    {
        "id": "kajazz_demo_website",
        "title": "Modern 5-Page Website (Proposal Example)",
        "project_type": "website",
        "client_name": "Acme Advisory",
        "request_text": (
            "Build a modern five-page website with login functionality. "
            "Finish quickly. We may add payments later."
        ),
        "sample_follow_up_reply": (
            "Target deadline is 15 March 2027. Client will provide all text and images. "
            "Budget is $4,500. Also add payments and an admin dashboard for Phase 1."
        ),
        "highlights": [
            "Confirmed: five-page website, login functionality",
            "Unclear: 'modern' design style, 'may add payments later'",
            "Missing: exact deadline ('quickly'), content ownership, budget",
        ],
    },
    {
        "id": "ecommerce_launch",
        "title": "Boutique E-Commerce Store",
        "project_type": "ecommerce",
        "client_name": "Verda Goods",
        "request_text": (
            "We need a sleek online store with product catalog, shopping cart, and Razorpay checkout. "
            "Our team will supply product photos and descriptions. Launch ASAP with a reasonable budget. "
            "Maybe add a mobile app and analytics dashboard eventually."
        ),
        "sample_follow_up_reply": (
            "Please target 30 April 2027. Budget is ₹120,000. Defer the mobile app to Phase 2, "
            "but include an admin dashboard and inventory tracking in Phase 1."
        ),
        "highlights": [
            "Confirmed: product catalog, cart, Razorpay checkout, client-owned product content",
            "Unclear: sleek design, reasonable budget, deferred mobile app & analytics",
            "Missing: exact deadline, acceptance criteria, hosting",
        ],
    },
    {
        "id": "saas_with_pii",
        "title": "SaaS Client Portal (With PII Masking Demo)",
        "project_type": "saas_mvp",
        "client_name": "Northstar Ops",
        "request_text": (
            "Hi, I'm Jordan Taylor from Northstar Ops. Reach me at jordan.taylor@northstar.example "
            "or +1-555-0199. Build a scalable web app with role-based login, booking workflow, "
            "and Stripe payments. Target deadline is 20 May 2027 and budget is $12,000. "
            "Please keep it clean and intuitive etc."
        ),
        "sample_follow_up_reply": (
            "Client will supply all copy and branding assets. Acceptance criteria: passes staging UAT "
            "on Chrome and Safari with zero P1 bugs. Hosted on AWS."
        ),
        "highlights": [
            "Demonstrates optional PII masking for email, phone, and sender name before external AI",
            "Confirmed: deadline, budget, booking workflow, Stripe payments, role-based login",
            "Unclear: scalable, clean, intuitive, etc.",
        ],
    },
]
