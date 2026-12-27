from datetime import UTC, datetime
from uuid import uuid4

from fastapi.testclient import TestClient

from app.api import assistant as assistant_api
from app.api.dependencies import (
    get_assistant_service,
    get_current_user,
    get_db,
    get_llm_provider,
)
from app.core.config import Settings
from app.core.rate_limit import PerUserRateLimiter
from app.main import app
from app.models import User
from app.schemas.assistant import AssistantAnswerRead


async def _empty_db():
    yield None


class StubAssistantService:
    def __init__(self) -> None:
        self.calls = 0

    async def ask(self, _user_id, request, _provider):
        self.calls += 1
        return AssistantAnswerRead(
            journey_id=request.journey_id,
            answer="A grounded test answer.",
            references=[],
            created_at=datetime.now(UTC),
        )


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


def test_assistant_rate_limit_is_per_user(monkeypatch) -> None:
    first_user = User(id=uuid4(), external_auth_id="first-assistant-user")
    second_user = User(id=uuid4(), external_auth_id="second-assistant-user")
    current_user = {"value": first_user}
    service = StubAssistantService()
    monkeypatch.setattr(
        assistant_api,
        "_assistant_rate_limiter",
        PerUserRateLimiter(requests=1, window_seconds=60),
    )
    app.dependency_overrides[get_current_user] = lambda: current_user["value"]
    app.dependency_overrides[get_assistant_service] = lambda: service
    app.dependency_overrides[get_llm_provider] = object
    try:
        client = TestClient(app)
        first_request = client.post("/assistant", json={"message": "First request"})
        limited_request = client.post("/assistant", json={"message": "Second request"})
        current_user["value"] = second_user
        other_user_request = client.post("/assistant", json={"message": "Other user"})
    finally:
        app.dependency_overrides.clear()

    assert first_request.status_code == 200
    assert limited_request.status_code == 429
    assert limited_request.json()["error"]["code"] == "rate_limited"
    assert int(limited_request.headers["retry-after"]) > 0
    assert other_user_request.status_code == 200
    assert service.calls == 2
