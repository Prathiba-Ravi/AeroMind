from uuid import uuid4

from fastapi.testclient import TestClient

from app.api.dependencies import (
    get_alert_service,
    get_authenticator,
    get_current_user,
)
from app.auth.providers import AuthenticationError
from app.main import app
from app.models import User


class StubAlertService:
    async def list_for_user(self, _user_id):
        return []

    async def mark_read(self, _alert_id, _user_id):
        return None


class RejectingAuthenticator:
    async def authenticate(self, _token):
        raise AuthenticationError("Bearer token is required")


def _test_user() -> User:
    return User(id=uuid4(), external_auth_id="alerts-api-user")


def test_alerts_are_authenticated_and_owner_scoped() -> None:
    app.dependency_overrides[get_alert_service] = lambda: StubAlertService()
    app.dependency_overrides[get_current_user] = _test_user
    try:
        client = TestClient(app)
        listing = client.get("/alerts")
        missing = client.patch(f"/alerts/{uuid4()}/read")
    finally:
        app.dependency_overrides.clear()

    assert listing.status_code == 200
    assert listing.json() == []
    assert missing.status_code == 404


def test_alert_list_requires_authentication() -> None:
    app.dependency_overrides[get_alert_service] = lambda: StubAlertService()
    app.dependency_overrides[get_authenticator] = lambda: RejectingAuthenticator()
    try:
        response = TestClient(app).get("/alerts")
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 401
