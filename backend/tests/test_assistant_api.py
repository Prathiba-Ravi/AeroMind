from uuid import uuid4

from fastapi.testclient import TestClient

from app.api.dependencies import get_current_user, get_db
from app.core.config import Settings
from app.main import app
from app.models import User


async def _empty_db():
    yield None


def test_assistant_endpoint_returns_503_when_gemini_key_is_missing(monkeypatch) -> None:
    monkeypatch.setattr(
        "app.api.dependencies.get_settings",
        lambda: Settings(gemini_api_key=None),
    )
    app.dependency_overrides[get_db] = _empty_db
    app.dependency_overrides[get_current_user] = lambda: User(
        id=uuid4(),
        external_auth_id="assistant-api-user",
    )
    try:
        response = TestClient(app).post("/assistant", json={"message": "Explain my journey"})
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 503
    assert response.json()["error"] == {
        "code": "service_unavailable",
        "message": "AI assistant unavailable: GEMINI_API_KEY is not configured",
        "details": None,
    }
