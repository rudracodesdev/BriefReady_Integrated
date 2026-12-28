from __future__ import annotations

import hmac
import threading
import time
import uuid
from collections import defaultdict, deque
from typing import Callable, Deque, Dict

from fastapi import Request, Response
from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware

from app.core.config import Settings


class SlidingWindowRateLimiter:
    """Thread-safe in-memory sliding-window rate limiter keyed by client IP."""

    def __init__(self, max_requests: int, window_seconds: int = 60) -> None:
        self.max_requests = max(1, max_requests)
        self.window_seconds = max(1, window_seconds)
        self._hits: Dict[str, Deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def check(self, client_key: str) -> tuple[bool, int]:
        now = time.monotonic()
        cutoff = now - self.window_seconds
        with self._lock:
            # Periodically prune stale IP buckets to prevent unbounded memory growth.
            if len(self._hits) > 512:
                stale = [k for k, v in self._hits.items() if not v or v[-1] <= cutoff]
                for k in stale:
                    del self._hits[k]
            bucket = self._hits[client_key]
            while bucket and bucket[0] <= cutoff:
                bucket.popleft()
            if len(bucket) >= self.max_requests:
                retry_after = max(1, int(self.window_seconds - (now - bucket[0])) + 1)
                return False, retry_after
            bucket.append(now)
            return True, 0

    def reset(self) -> None:
        with self._lock:
            self._hits.clear()


def verify_api_key(provided: str | None, configured: str) -> bool:
    """Constant-time API token check. Returns True when auth is disabled (empty config)."""
    if not configured:
        return True
    if not provided:
        return False
    return hmac.compare_digest(provided.strip(), configured.strip())


def _extract_client_ip(request: Request) -> str:
    # Prefer the rightmost proxy-appended hop to avoid spoofed leftmost X-Forwarded-For values.
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        hops = [h.strip() for h in forwarded.split(",") if h.strip()]
        if hops:
            return hops[-1]
    return request.client.host if request.client else "unknown"


class SecurityMiddleware(BaseHTTPMiddleware):
    """Adds request IDs, strict HTTP security headers, and optional rate limiting."""

    def __init__(self, app, settings: Settings, limiter: SlidingWindowRateLimiter) -> None:
        super().__init__(app)
        self.settings = settings
        self.limiter = limiter

    async def dispatch(self, request: Request, call_next: Callable) -> Response:
        raw_req_id = request.headers.get("x-request-id", "")
        request_id = raw_req_id[:64] if raw_req_id.replace("-", "").isalnum() else str(uuid.uuid4())
        request.state.request_id = request_id

        if (
            self.settings.rate_limit_enabled
            and request.url.path.startswith(self.settings.api_v1_prefix)
            and (
                request.method in {"POST", "PUT", "PATCH", "DELETE"}
                or "/public/approval/" in request.url.path
            )
        ):
            client_ip = _extract_client_ip(request)
            allowed, retry_after = self.limiter.check(client_ip)
            if not allowed:
                return JSONResponse(
                    status_code=429,
                    headers={"Retry-After": str(retry_after), "X-Request-ID": request_id},
                    content={
                        "error": {
                            "code": "rate_limit_exceeded",
                            "message": "Rate limit exceeded. Please retry shortly.",
                            "details": {"retry_after_seconds": retry_after},
                            "request_id": request_id,
                        }
                    },
                )

        response = await call_next(request)
        response.headers["X-Request-ID"] = request_id
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        response.headers["Permissions-Policy"] = "geolocation=(), microphone=(), camera=()"
        if request.url.path.startswith(self.settings.api_v1_prefix):
            response.headers["Cache-Control"] = "no-store"
        return response
