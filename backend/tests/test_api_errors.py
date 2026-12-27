from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

from app.core.errors import install_api_error_handlers


def _error_test_app() -> FastAPI:
    app = FastAPI()
    install_api_error_handlers(app)

    @app.get("/http-error")
    async def http_error() -> None:
        raise HTTPException(
            status_code=400,
            detail="Bearer abcdefghijklmnopqrstuvwxyz",
        )

    @app.get("/unexpected-error")
    async def unexpected_error() -> None:
        raise RuntimeError("access_token=do-not-return-this")

    return app


def test_http_error_response_uses_envelope_and_redacts_bearer_token() -> None:
    response = TestClient(_error_test_app(), raise_server_exceptions=False).get(
        "/http-error"
    )

    assert response.status_code == 400
    assert response.json() == {
        "error": {
            "code": "bad_request",
            "message": "Bearer [REDACTED]",
            "details": None,
        }
    }


def test_unexpected_error_is_generic_and_does_not_echo_token() -> None:
    response = TestClient(_error_test_app(), raise_server_exceptions=False).get(
        "/unexpected-error"
    )

    assert response.status_code == 500
    assert response.json() == {
        "error": {
            "code": "internal_server_error",
            "message": "An unexpected error occurred",
            "details": None,
        }
    }
    assert "do-not-return-this" not in response.text
