from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes import approvals, auth, findings, health, projects, replies, round3, v2
from app.core.config import Settings, get_settings
from app.core.exceptions import register_exception_handlers
from app.core.security import SecurityMiddleware, SlidingWindowRateLimiter
from app.db.init_db import init_db
from app.db.session import get_engine

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)s | %(name)s | %(message)s",
)
logger = logging.getLogger("briefready")


def create_app(settings_override: Settings | None = None) -> FastAPI:
    settings = settings_override or get_settings()

    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        if settings.auto_create_tables:
            init_db(get_engine())
            logger.info("Database schema verified.")
        logger.info(
            "BriefReady API started (env=%s, gemini_configured=%s).",
            settings.app_env,
            settings.gemini_configured,
        )
        yield
        logger.info("BriefReady API shutting down.")

    app = FastAPI(
        title=settings.app_name,
        version="1.0.0",
        description=(
            "Requirement analysis backend for freelancers and small teams. "
            "Converts unstructured client requests into evidence-linked, reviewable project briefs "
            "with hybrid Gemini + rule-engine extraction, two-step quote verification, PII masking, "
            "scope-expansion detection, version diffs, and blocker-gated approvals."
        ),
        lifespan=lifespan,
    )

    limiter = SlidingWindowRateLimiter(
        max_requests=settings.rate_limit_requests_per_minute,
        window_seconds=60,
    )
    app.state.rate_limiter = limiter

    app.add_middleware(SecurityMiddleware, settings=settings, limiter=limiter)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_origin_regex=(settings.cors_origin_regex.strip() or None),
        # Auth uses Authorization Bearer tokens (not cookies), so disable wildcard credentialed CORS.
        allow_credentials=False,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["*"],
    )

    register_exception_handlers(app)

    app.include_router(health.router)
    app.include_router(auth.router)
    app.include_router(projects.router)
    app.include_router(findings.router)
    app.include_router(replies.router)
    app.include_router(approvals.router)
    app.include_router(round3.router)
    app.include_router(v2.router)

    # The UI is hosted separately on GitHub Pages; this service exposes the API only.

    return app


app = create_app()
