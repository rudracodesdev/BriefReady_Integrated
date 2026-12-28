from __future__ import annotations

from unittest.mock import AsyncMock, patch

from app.core.config import Settings
from app.core.enums import FindingOrigin
from app.services.gemini_client import GeminiExtractionResult
from app.services.pii_masker import mask_pii, unmask_text
from app.services.rule_engine import CandidateFinding
from app.services.verifier import verify_finding


DEMO_REQUEST = (
    "Build a modern five-page website with login functionality. "
    "Finish quickly. We may add payments later."
)

DEMO_FOLLOW_UP = (
    "Target deadline is 15 March 2027. Client will provide all text and images. "
    "Budget is $4,500. Also add payments and an admin dashboard for Phase 1."
)


def test_health_and_transparency_metadata(client):
    res = client.get("/health")
    assert res.status_code == 200
    assert res.json()["status"] == "ok"
    assert res.headers["x-content-type-options"] == "nosniff"
    assert res.headers["x-frame-options"] == "DENY"

    ready = client.get("/ready")
    assert ready.status_code == 200
    assert ready.json()["database"] == "ok"

    meta = client.get("/api/v1/meta/transparency")
    assert meta.status_code == 200
    body = meta.json()
    assert "decision-support tool" in body["limitations_statement"]
    assert body["privacy_controls"]["default_mask_pii"] is True

    assert client.get("/api/v1/samples").status_code == 200
    assert client.get("/api/v1/templates").status_code == 200
    assert client.get("/api/v1/vague-terms").status_code == 200


def test_empty_and_whitespace_input_rejected_cleanly(client):
    r1 = client.post("/api/v1/analyze", json={"request_text": ""})
    assert r1.status_code == 422
    assert r1.json()["error"]["code"] == "validation_error"

    r2 = client.post("/api/v1/analyze", json={"request_text": "   \n\t  "})
    assert r2.status_code == 422
    assert r2.json()["error"]["code"] == "validation_error"


def test_proposal_example_classification_and_confirmed_only_brief(client):
    res = client.post(
        "/api/v1/analyze",
        json={
            "project_name": "Acme Website",
            "project_type": "website",
            "request_text": DEMO_REQUEST,
        },
    )
    assert res.status_code == 200
    data = res.json()
    by_key = {f["canonical_key"]: f for f in data["findings"]}

    assert by_key["deliverable:five_page_website"]["status"] == "confirmed"
    assert by_key["deliverable:five_page_website"]["evidence_verified"] is True
    assert by_key["feature:login"]["status"] == "confirmed"
    assert by_key["feature:login"]["evidence_verified"] is True
    assert by_key["design:design_style"]["status"] == "unclear"
    assert "modern" in [t.lower() for t in by_key["design:design_style"]["vague_terms"]]
    assert by_key["feature:payments"]["status"] == "unclear"
    assert by_key["feature:payments"]["is_scope_deferred"] is True
    assert by_key["gap:deadline"]["status"] == "missing"
    assert by_key["gap:content_ownership"]["status"] == "missing"

    # Missing items never marked confirmed
    for f in data["findings"]:
        if f["is_gap_detected"]:
            assert f["status"] == "missing"
            assert f["evidence_verified"] is False

    # Brief isolates confirmed scope from unclear/missing
    md = data["brief_markdown"]
    confirmed_section = md.split("## 1. Confirmed Scope")[1].split("## ")[0]
    assert "Five-page website" in confirmed_section
    assert "Login functionality" in confirmed_section
    assert "Design style" not in confirmed_section
    assert "Payments scope" not in confirmed_section


def test_unsupported_quote_never_verified():
    source = "Build a five-page website with login functionality."
    hallucinated = CandidateFinding(
        canonical_key="feature:payments",
        category="feature",
        title="Payments integration",
        description="Client asked for Stripe payments.",
        status="confirmed",
        priority="P1",
        evidence_quote="integrate Stripe payments with webhooks",
        origin=FindingOrigin.GEMINI.value,
    )
    verified = verify_finding(hallucinated, source)
    assert verified.evidence_span_valid is False
    assert verified.evidence_verified is False
    assert verified.hallucination_stripped is True
    assert verified.evidence_quote is None
    assert verified.needs_human_review is True
    assert verified.status == "missing"


def test_mismatched_support_quote_never_verified():
    source = "Build a five-page website with login functionality."
    mismatched = CandidateFinding(
        canonical_key="feature:payments",
        category="feature",
        title="Payments integration",
        description="Payments requested.",
        status="confirmed",
        priority="P1",
        evidence_quote="five-page website",
        origin=FindingOrigin.GEMINI.value,
    )
    verified = verify_finding(mismatched, source)
    assert verified.evidence_span_valid is True
    assert verified.evidence_support_valid is False
    assert verified.evidence_verified is False
    assert verified.status == "unclear"


def test_pii_masking_and_unmasking_preserves_dates_and_money():
    raw = (
        "Hi, I'm Priya Nair from Northstar Ops. Email priya.nair@northstar.example "
        "or call +91 98765 43210. Deadline is 20 May 2027, budget $12,000."
    )
    res = mask_pii(raw, enabled=True, known_names=["Priya Nair"])
    assert "priya.nair@northstar.example" not in res.masked_text
    assert "98765" not in res.masked_text
    assert "Priya Nair" not in res.masked_text
    assert "20 May 2027" in res.masked_text
    assert "$12,000" in res.masked_text
    assert unmask_text(res.masked_text, res.redaction_map) == raw

    clean = mask_pii(DEMO_REQUEST, enabled=True)
    assert clean.masked_text == DEMO_REQUEST
    assert clean.summary()["total_masked"] == 0


def test_full_lifecycle_reply_idempotency_scope_expansion_diff_and_blocker_gate(client):
    # 1. Create project with initial request
    create_res = client.post(
        "/api/v1/projects",
        json={
            "name": "Kajazz Demo Site",
            "client_name": "Acme Advisory",
            "project_type": "website",
            "request_text": DEMO_REQUEST,
        },
    )
    assert create_res.status_code == 201
    proj = create_res.json()
    pid = proj["id"]
    assert proj["current_version"] == 1
    assert proj["draft_status"] == "pending_client_clarification"
    assert proj["fallback_used"] is True

    # 2. Approval MUST fail with 409 because P1 blockers (deadline & content ownership) are open
    check_before = client.get(f"/api/v1/projects/{pid}/approvals/check")
    assert check_before.status_code == 200
    assert check_before.json()["can_approve"] is False
    assert check_before.json()["blocker_count"] >= 2

    blocked_res = client.post(
        f"/api/v1/projects/{pid}/approvals",
        json={"decision": "approved", "approver_name": "Alex Client", "approver_role": "client"},
    )
    assert blocked_res.status_code == 409
    assert blocked_res.json()["error"]["code"] == "approval_blocked"

    # 3. Process follow-up reply resolving P1 blockers AND triggering scope expansion
    reply_res = client.post(
        f"/api/v1/projects/{pid}/replies",
        json={"reply_text": DEMO_FOLLOW_UP, "idempotency_key": "reply-001"},
    )
    assert reply_res.status_code == 200
    r_body = reply_res.json()
    assert r_body["duplicate_detected"] is False
    assert r_body["version_number"] == 2
    assert r_body["project"]["target_deadline"] == "2027-03-15"
    assert r_body["project"]["budget_amount"] == 4500.0
    assert r_body["project"]["budget_currency"] == "USD"

    alert_types = {a["alert_type"] for a in r_body["project"]["alerts"]}
    assert "scope_expansion" in alert_types

    # 4. Duplicate reply (same text AND/OR same idempotency key) MUST NOT double-update
    dup_by_key = client.post(
        f"/api/v1/projects/{pid}/replies",
        json={"reply_text": "Different text same key", "idempotency_key": "reply-001"},
    )
    assert dup_by_key.status_code == 200
    assert dup_by_key.json()["duplicate_detected"] is True
    assert dup_by_key.json()["version_number"] == 2

    dup_by_hash = client.post(
        f"/api/v1/projects/{pid}/replies",
        json={"reply_text": "   " + DEMO_FOLLOW_UP.upper() + "  "},
    )
    assert dup_by_hash.status_code == 200
    assert dup_by_hash.json()["duplicate_detected"] is True
    assert dup_by_hash.json()["version_number"] == 2

    # 5. Version history & diff v1 -> v2
    diff_res = client.get(f"/api/v1/projects/{pid}/versions/diff?from_version=1&to_version=2")
    assert diff_res.status_code == 200
    diff = diff_res.json()
    changed_keys = {c["canonical_key"] for c in diff["status_changes"]}
    assert "gap:deadline" in changed_keys
    assert "gap:content_ownership" in changed_keys
    assert "feature:payments" in changed_keys
    assert any(f["canonical_key"] == "feature:admin_dashboard" for f in diff["added_findings"])

    # 6. Manual deliverable CRUD + export endpoints
    d_create = client.post(
        f"/api/v1/projects/{pid}/deliverables",
        json={"title": "QA Browser Matrix", "phase": "phase_1", "is_confirmed": True},
    )
    assert d_create.status_code == 201
    did = d_create.json()["id"]
    assert client.patch(f"/api/v1/projects/{pid}/deliverables/{did}", json={"status": "done"}).status_code == 200
    assert client.delete(f"/api/v1/projects/{pid}/deliverables/{did}").status_code == 200
    assert client.get(f"/api/v1/projects/{pid}/brief/markdown").status_code == 200
    assert client.get(f"/api/v1/projects/{pid}/questions/copy").status_code == 200

    # 7. Resolve design style via human edit so approval succeeds under freelancer_standard
    check_after = client.get(f"/api/v1/projects/{pid}/approvals/check")
    assert check_after.json()["can_approve"] is True

    approve_res = client.post(
        f"/api/v1/projects/{pid}/approvals",
        json={"decision": "approved", "approver_name": "Acme Owner", "approver_role": "client", "notes": "Approved for kickoff."},
    )
    assert approve_res.status_code == 201
    assert approve_res.json()["decision"] == "approved"

    # 8. Delete cascades cleanly
    del_res = client.delete(f"/api/v1/projects/{pid}")
    assert del_res.status_code == 200
    assert client.get(f"/api/v1/projects/{pid}").status_code == 404


def test_missing_item_cannot_be_confirmed_without_note_or_quote(client):
    p = client.post(
        "/api/v1/projects",
        json={"name": "Guardrail Check", "project_type": "website", "request_text": DEMO_REQUEST},
    ).json()
    pid = p["id"]
    missing_gap = next(f for f in p["findings"] if f["canonical_key"] == "gap:content_ownership")
    bad = client.patch(f"/api/v1/projects/{pid}/findings/{missing_gap['id']}", json={"status": "confirmed"})
    assert bad.status_code == 409

    ok = client.patch(
        f"/api/v1/projects/{pid}/findings/{missing_gap['id']}",
        json={"status": "confirmed", "human_notes": "Confirmed by client on call: client supplies copy."},
    )
    assert ok.status_code == 200
    assert ok.json()["status"] == "confirmed"


def test_mocked_gemini_hybrid_extraction_and_unmasking(client):
    fake_gemini = GeminiExtractionResult(
        used_gemini=True,
        fallback_used=False,
        findings=[
            CandidateFinding(
                canonical_key="feature:custom_crm_sync",
                category="integration",
                title="HubSpot CRM sync",
                description="Sync leads for [EMAIL_1].",
                status="confirmed",
                priority="P2",
                evidence_quote="sync leads to HubSpot for [EMAIL_1]",
                origin=FindingOrigin.GEMINI.value,
                confidence=0.93,
            )
        ],
    )
    with patch("app.services.pipeline.extract_with_gemini", new=AsyncMock(return_value=fake_gemini)):
        res = client.post(
            "/api/v1/analyze",
            json={
                "request_text": "Build a landing page and sync leads to HubSpot for owner@acme.example.",
                "project_type": "website",
                "mask_pii": True,
                "use_ai": True,
            },
        )
    assert res.status_code == 200
    body = res.json()
    assert body["ai_disclosure"]["extraction_engine"].startswith("gemini:")
    assert body["pii_summary"]["counts"]["email"] == 1
    by_key = {f["canonical_key"]: f for f in body["findings"]}
    assert by_key["feature:custom_crm_sync"]["evidence_verified"] is True
    assert "owner@acme.example" in by_key["feature:custom_crm_sync"]["evidence_quote"]


def test_v2_intelligence_cleaner_conflicts_share_pdf_and_change_request(client):
    # 1. Messy chat cleaner
    messy = (
        "[12/10/2026, 2:32 pm] Rahul: Messages and calls are end-to-end encrypted.\n"
        "[12/10/2026, 2:33 pm] Rahul: Hey need a simple login and sync with Excel :rocket:\n"
        "[12/10/2026, 2:34 pm] Rahul: <Media omitted>\n"
        "[12/10/2026, 2:35 pm] Client: Unlimited revisions please, pay after launch!"
    )
    cleaned = client.post("/api/v1/intake/clean-chat", json={"raw_text": messy})
    assert cleaned.status_code == 200
    c_body = cleaned.json()
    assert c_body["detected_format"] == "whatsapp"
    assert "Rahul: Hey need a simple login" in c_body["cleaned_text"]
    assert "<Media omitted>" not in c_body["cleaned_text"]

    # 2. Cross-file conflicts
    cc = client.post(
        "/api/v1/intake/cross-conflicts",
        json={
            "sources": [
                {"label": "Email.txt", "text": "Target deadline is 15 March 2027. Budget is $5,000. Include payments in Phase 1."},
                {"label": "WhatsApp.txt", "text": "Need this by Friday. Budget is $2,000. Skip payments for now."},
            ]
        },
    )
    assert cc.status_code == 200
    conflict_fields = {c["field"] for c in cc.json()["conflicts"]}
    assert {"deadline", "budget", "payments"}.issubset(conflict_fields)

    # 3. Intelligence analyze (icebergs, red flags, contradictions, PII company masking)
    intel = client.post(
        "/api/v1/intelligence/analyze",
        json={
            "text": "Hi I'm Priya Nair from Northstar Technologies. Build a full e-commerce site, super simple, by Friday. Simple login, sync with Excel, unlimited revisions, and pay after launch.",
            "mask_pii": True,
        },
    )
    assert intel.status_code == 200
    ib = intel.json()
    assert ib["detected_domain"]["project_type"] == "ecommerce"
    assert len(ib["iceberg_features"]) >= 2
    assert len(ib["red_flags"]) >= 2
    assert len(ib["contradictions"]) >= 2
    assert "Northstar Technologies" not in ib["pii_shield"]["masked_preview"]

    # 4. Share link + Public zero-login approval + Lock + Post-approval Change Request + PDF export
    proj = client.post(
        "/api/v1/projects",
        json={"name": "Award Demo", "project_type": "website", "request_text": DEMO_REQUEST},
    ).json()
    pid = proj["id"]

    # Edit provenance check: modifying a confirmed item detaches the old client quote
    conf_finding = next(f for f in proj["findings"] if f["status"] == "confirmed")
    edited = client.patch(
        f"/api/v1/projects/{pid}/findings/{conf_finding['id']}",
        json={"title": "Custom modified 6-page website"},
    )
    assert edited.status_code == 200
    assert edited.json()["origin"] == "human"
    assert edited.json()["evidence_quote"] is None

    # Create share link
    share = client.post(f"/api/v1/projects/{pid}/share", json={"base_url": "http://127.0.0.1:5500"})
    assert share.status_code == 201
    token = share.json()["token"]

    pub = client.get(f"/api/v1/public/approval/{token}")
    assert pub.status_code == 200
    assert pub.json()["is_locked"] is False

    locked = client.post(
        f"/api/v1/public/approval/{token}/submit",
        json={"signer_name": "Alex Judge", "answers": {"deadline": "A"}, "confirm_lock": True},
    )
    assert locked.status_code == 200
    assert locked.json()["is_locked"] is True
    assert len(locked.json()["lock_hash"]) == 64

    # Change request ("quick favor") detector
    cr = client.post(
        f"/api/v1/projects/{pid}/change-requests/detect",
        json={"message": "Hey quick favor, can you also add dark mode and SMS alerts?"},
    )
    assert cr.status_code == 200
    assert cr.json()["is_out_of_scope"] is True
    assert len(cr.json()["additions"]) >= 2

    # Real PDF export (when PyMuPDF installed)
    pdf = client.get(f"/api/v1/projects/{pid}/export/pdf")
    assert pdf.status_code in (200, 503)
    if pdf.status_code == 200:
        assert pdf.content.startswith(b"%PDF")
