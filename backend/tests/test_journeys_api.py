from uuid import uuid4

from fastapi.testclient import TestClient

from app.api.dependencies import (
    get_authenticator,
    get_current_user,
    get_journey_analysis_service,
    get_journey_service,
)
from app.auth.providers import AuthenticationError
from app.main import app
from app.models import User
from app.schemas.analysis import JourneyAnalysisRead
from app.services.journeys import JourneyValidationError


class StubJourneyService:
    async def list_for_user(self, _user_id):
        return []

    async def get_for_user(self, _journey_id, _user_id):
        return None

    async def create(self, _user_id, _request):
        raise JourneyValidationError("Invalid flight sequence")

    async def update(self, _journey_id, _user_id, _request):
        return None

    async def delete(self, _journey_id, _user_id):
        return False


class StubJourneyAnalysisService:
    async def analyze(self, _journey_id, _user_id):
        return None

    async def find_rescue(self, _journey_id, _user_id):
        return None


class StubJourneyAnalysisNoticeService:
    async def analyze(self, journey_id, _user_id):
        return JourneyAnalysisRead(
            journey_id=journey_id,
            connections=[],
            notice=(
                "This analysis is informational; any rescue alternatives are possible "
                "and not confirmed bookable."
            ),
        )

    async def find_rescue(self, _journey_id, _user_id):
        return None


class RejectingAuthenticator:
    async def authenticate(self, _token):
        raise AuthenticationError("Bearer token is required")


def _test_user() -> User:
    return User(id=uuid4(), external_auth_id="journey-api-user")


def test_unauthenticated_journey_request_returns_401() -> None:
    app.dependency_overrides[get_journey_service] = lambda: StubJourneyService()
    app.dependency_overrides[get_authenticator] = lambda: RejectingAuthenticator()
    try:
        response = TestClient(app).get("/journeys")
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 401


def test_other_users_journey_is_hidden_with_404() -> None:
    app.dependency_overrides[get_journey_service] = lambda: StubJourneyService()
    app.dependency_overrides[get_current_user] = _test_user
    try:
        response = TestClient(app).get(f"/journeys/{uuid4()}")
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 404
    assert response.status_code != 403


def test_analysis_and_rescue_hide_other_users_journeys() -> None:
    app.dependency_overrides[get_journey_analysis_service] = (
        lambda: StubJourneyAnalysisService()
    )
    app.dependency_overrides[get_current_user] = _test_user
    journey_id = uuid4()
    try:
        analysis = TestClient(app).get(f"/journeys/{journey_id}/analysis")
        rescue = TestClient(app).post(f"/journeys/{journey_id}/rescue")
    finally:
        app.dependency_overrides.clear()

    assert analysis.status_code == 404
    assert rescue.status_code == 404


def test_analysis_response_always_includes_notice() -> None:
    app.dependency_overrides[get_journey_analysis_service] = (
        lambda: StubJourneyAnalysisNoticeService()
    )
    app.dependency_overrides[get_current_user] = _test_user
    try:
        response = TestClient(app).get(f"/journeys/{uuid4()}/analysis")
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 200
    assert response.json()["notice"] == (
        "This analysis is informational; any rescue alternatives are possible and not "
        "confirmed bookable."
    )


def test_invalid_journey_input_returns_422() -> None:
    app.dependency_overrides[get_journey_service] = lambda: StubJourneyService()
    app.dependency_overrides[get_current_user] = _test_user
    try:
        response = TestClient(app).post(
            "/journeys",
            json={"name": "Empty", "segments": []},
        )
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 422
    assert response.json()["error"]["code"] == "validation_error"
    assert response.json()["error"]["message"] == "Request validation failed"
    assert response.json()["error"]["details"]


def test_invalid_flight_sequence_returns_422() -> None:
    app.dependency_overrides[get_journey_service] = lambda: StubJourneyService()
    app.dependency_overrides[get_current_user] = _test_user
    try:
        response = TestClient(app).post(
            "/journeys",
            json={"name": "Invalid", "segments": [str(uuid4())]},
        )
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 422
