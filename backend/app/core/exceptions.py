from __future__ import annotations

import logging
from typing import Any, Dict, Optional

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy.exc import IntegrityError, SQLAlchemyError

logger = logging.getLogger("briefready.errors")


class BriefReadyError(Exception):
    """Base domain exception mapped to structured JSON responses."""

    def __init__(
        self,
        message: str,
        *,
        status_code: int = 400,
        code: str = "bad_request",
        details: Optional[Dict[str, Any]] = None,
    ) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.code = code
        self.details = details or {}


class NotFoundError(BriefReadyError):
    def __init__(self, resource: str, identifier: str) -> None:
        super().__init__(
            f"{resource} '{identifier}' was not found.",
            status_code=404,
            code="not_found",
            details={"resource": resource, "id": identifier},
        )


class ConflictError(BriefReadyError):
    def __init__(
        self,
        message: str,
        *,
        code: str = "conflict",
        details: Optional[Dict[str, Any]] = None,
    ) -> None:
        super().__init__(message, status_code=409, code=code, details=details)


class ApprovalBlockedError(ConflictError):
    def __init__(self, blockers: list[dict[str, Any]]) -> None:
        super().__init__(
            "Sign-off blocked by unresolved approval criteria or P1 blockers.",
            code="approval_blocked",
            details={"blocker_count": len(blockers), "blockers": blockers},
        )


class UnauthorizedError(BriefReadyError):
    def __init__(self, message: str = "Invalid or missing API key.") -> None:
        super().__init__(message, status_code=401, code="unauthorized")


class PayloadTooLargeError(BriefReadyError):
    def __init__(self, message: str, *, limit: int) -> None:
        super().__init__(
            message,
            status_code=413,
            code="payload_too_large",
            details={"max_chars": limit},
        )


class RateLimitExceededError(BriefReadyError):
    def __init__(self, retry_after_seconds: int) -> None:
        super().__init__(
            "Rate limit exceeded. Please retry shortly.",
            status_code=429,
            code="rate_limit_exceeded",
            details={"retry_after_seconds": retry_after_seconds},
        )


def _error_body(
    request: Request,
    *,
    code: str,
    message: str,
    details: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    return {
        "error": {
            "code": code,
            "message": message,
            "details": details or {},
            "request_id": getattr(request.state, "request_id", None),
        }
    }


def register_exception_handlers(app: FastAPI) -> None:
    @app.exception_handler(BriefReadyError)
    async def handle_domain_error(request: Request, exc: BriefReadyError) -> JSONResponse:
        headers: Dict[str, str] = {}
        if exc.status_code == 429 and "retry_after_seconds" in exc.details:
            headers["Retry-After"] = str(exc.details["retry_after_seconds"])
        return JSONResponse(
            status_code=exc.status_code,
            content=_error_body(request, code=exc.code, message=exc.message, details=exc.details),
            headers=headers,
        )

    @app.exception_handler(RequestValidationError)
    async def handle_validation_error(
        request: Request, exc: RequestValidationError
    ) -> JSONResponse:
        sanitized_errors = []
        for err in exc.errors():
            sanitized_errors.append(
                {
                    "field": ".".join(str(part) for part in err.get("loc", ())),
                    "message": err.get("msg", "Invalid value"),
                    "type": err.get("type", "value_error"),
                }
            )
        return JSONResponse(
            status_code=422,
            content=_error_body(
                request,
                code="validation_error",
                message="Request validation failed.",
                details={"errors": sanitized_errors},
            ),
        )

    @app.exception_handler(IntegrityError)
    async def handle_integrity_error(request: Request, exc: IntegrityError) -> JSONResponse:
        logger.warning("Database integrity conflict on %s %s", request.method, request.url.path)
        return JSONResponse(
            status_code=409,
            content=_error_body(
                request,
                code="database_conflict",
                message="A conflicting record already exists.",
            ),
        )

    @app.exception_handler(SQLAlchemyError)
    async def handle_sqlalchemy_error(request: Request, exc: SQLAlchemyError) -> JSONResponse:
        logger.exception("Database error on %s %s", request.method, request.url.path)
        return JSONResponse(
            status_code=503,
            content=_error_body(
                request,
                code="database_unavailable",
                message="A database error occurred. Please retry.",
            ),
        )

    @app.exception_handler(Exception)
    async def handle_unexpected_error(request: Request, exc: Exception) -> JSONResponse:
        logger.exception("Unhandled error on %s %s", request.method, request.url.path)
        return JSONResponse(
            status_code=500,
            content=_error_body(
                request,
                code="internal_server_error",
                message="An unexpected internal error occurred.",
            ),
        )
