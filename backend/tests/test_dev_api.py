from uuid import UUID, uuid4

from fastapi.testclient import TestClient

from app.api.dependencies import get_current_user, get_dev_simulation_service
from app.core.config import Settings
from app.main import app, create_app
from app.models import User


class StubDevSimulationService:
    async def simulate_delay(self, _flight_id: UUID) -> bool | None:
        return True


def _test_user() -> User:
    return User(id=uuid4(), external_auth_id="dev-api-user")


def test_development_simulation_endpoint_is_authenticated_and_deterministic() -> None:
    flight_id = uuid4()
    app.dependency_overrides[get_dev_simulation_service] = (
        lambda: StubDevSimulationService()
    )
    app.dependency_overrides[get_current_user] = _test_user
    try:
        response = TestClient(app).post(
            "/dev/simulate-disruption",
            json={"flight_id": str(flight_id)},
        )
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 200
    assert response.json() == {
        "flight_id": str(flight_id),
        "status": "delayed",
        "message": "Simulated 30-minute delay; the poller will record the change.",
    }


def test_simulation_endpoint_is_not_registered_in_production() -> None:
    production_app = create_app(
        Settings(
            environment="production",
            auth_mode="oidc",
            oidc_issuer="https://issuer.example.com/",
            oidc_audience="aeromind",
            oidc_jwks_url="https://issuer.example.com/.well-known/jwks.json",
        )
    )

    assert "/dev/simulate-disruption" not in production_app.openapi()["paths"]


def test_zero_poll_interval_disables_lifespan_worker() -> None:
    polling_disabled_app = create_app(Settings(poll_interval_seconds=0))

    with TestClient(polling_disabled_app) as client:
        response = client.get("/health")

    assert response.status_code == 200
