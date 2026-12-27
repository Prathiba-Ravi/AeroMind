import logging
import re

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

_logger = logging.getLogger("aeromind.api.errors")
_ERROR_CODES = {
    400: "bad_request",
    401: "unauthorized",
    403: "forbidden",
    404: "not_found",
    409: "conflict",
    413: "payload_too_large",
    422: "validation_error",
    429: "rate_limited",
    502: "bad_gateway",
    503: "service_unavailable",
}
_SAFE_RESPONSE_HEADERS = {"allow", "retry-after", "www-authenticate"}
_REDACTION_PATTERNS = (
    (re.compile(r"(?i)\bbearer\s+[A-Za-z0-9._~+/-]{16,}"), "Bearer [REDACTED]"),
    (re.compile(r"\bAIza[0-9A-Za-z_-]{20,}\b"), "[REDACTED]"),
    (
        re.compile(
            r"\beyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\b"
        ),
        "[REDACTED]",
    ),
    (
        re.compile(
            r"(?i)\b(access[_-]?token|api[_-]?key|token|password|secret)\b\s*[:=]\s*(['\"]?)([^\s,'\";]+)"
        ),
        r"\1=[REDACTED]",
    ),
    (re.compile(r"(://[^:/\s]+:)[^@/\s]+@"), r"\1[REDACTED]@"),
)


def _response(
    status_code: int,
    code: str,
    message: str,
    details: object,
    headers: dict[str, str] | None = None,
) -> JSONResponse:
    return JSONResponse(
        status_code=status_code,
        content={
            "error": {
                "code": code,
                "message": message,
                "details": details,
            }
        },
        headers=headers,
    )


def _safe_message(value: str) -> str:
    for pattern, replacement in _REDACTION_PATTERNS:
        value = pattern.sub(replacement, value)
    return value


def install_api_error_handlers(app: FastAPI) -> None:
    @app.exception_handler(StarletteHTTPException)
    async def handle_http_error(
        _request: Request,
        exc: StarletteHTTPException,
    ) -> JSONResponse:
        code = _ERROR_CODES.get(exc.status_code, "http_error")
        message = _safe_message(exc.detail) if isinstance(exc.detail, str) else "Request failed"
        headers = {
            name: value
            for name, value in (exc.headers or {}).items()
            if name.lower() in _SAFE_RESPONSE_HEADERS
        }
        return _response(exc.status_code, code, message, None, headers)

    @app.exception_handler(RequestValidationError)
    async def handle_validation_error(
        _request: Request,
        exc: RequestValidationError,
    ) -> JSONResponse:
        details = [{"code": str(error["type"])} for error in exc.errors()]
        return _response(422, "validation_error", "Request validation failed", details)

    @app.exception_handler(Exception)
    async def handle_unexpected_error(
        _request: Request,
        exc: Exception,
    ) -> JSONResponse:
        _logger.error("Unhandled API exception (%s)", type(exc).__name__)
        return _response(
            500,
            "internal_server_error",
            "An unexpected error occurred",
            None,
        )


__all__ = ["install_api_error_handlers"]
