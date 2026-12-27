from datetime import date
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from app.api import live_flights as live_flights_api
from app.api.dependencies import get_current_user
from app.api.live_flights import get_live_flight_lookup_service
from app.core.rate_limit import PerUserRateLimiter
from app.main import app
from app.models import User
from app.providers.live_flights import (
    AeroDataBoxProvider,
    AeroDataBoxQuotaError,
    AeroDataBoxUnavailableError,
)
from app.services.live_flights import LiveFlightLookupService


class FakeResponse:
    def __init__(self, payload, status_code: int = 200) -> None:
        self._payload = payload
        self.status_code = status_code
        self.is_error = status_code >= 400

    def json(self):
        return self._payload


class FakeAsyncClient:
    payload = []
    status_code = 200
    calls = []

    def __init__(self, **_kwargs) -> None:
        pass

    async def __aenter__(self):
        return self

    async def __aexit__(self, *_args) -> None:
        return None

    async def get(self, url, headers):
        self.calls.append((url, headers))
        return FakeResponse(self.payload, self.status_code)


def _sample_flight(number: str, origin: str, destination: str) -> dict:
    return {
        "number": number,
        "status": "Departed",
        "airline": {"name": "Example Air"},
        "departure": {
            "airport": {"iata": origin, "name": f"{origin} Airport"},
            "scheduledTime": {"local": "2026-12-27 09:00+04:00"},
            "actualTime": {"local": "2026-12-27 09:10+04:00"},
        },
        "arrival": {
            "airport": {"iata": destination, "name": f"{destination} Airport"},
            "scheduledTime": {"local": "2026-12-27 13:00+04:00"},
        },
    }


def _client(service: LiveFlightLookupService | None = None) -> TestClient:
    user = User(id=uuid4(), external_auth_id="live-lookup-user")
    app.dependency_overrides[get_current_user] = lambda: user
    if service is not None:
        app.dependency_overrides[get_live_flight_lookup_service] = lambda: service
    return TestClient(app)


@pytest.fixture(autouse=True)
def clear_overrides():
    yield
    app.dependency_overrides.clear()


def test_lookup_returns_every_leg_and_caches_for_five_minutes(monkeypatch) -> None:
    FakeAsyncClient.payload = [
        _sample_flight("AA100", "JFK", "LAX"),
        _sample_flight("AA100", "LAX", "SFO"),
    ]
    FakeAsyncClient.status_code = 200
    FakeAsyncClient.calls = []
    monkeypatch.setattr("app.providers.live_flights.httpx.AsyncClient", FakeAsyncClient)
    service = LiveFlightLookupService(AeroDataBoxProvider("fake-secret"))
    client = _client(service)

    first = client.post(
        "/live/flights/lookup",
        json={"flight_number": "aa100", "date_local": date.today().isoformat()},
    )
    second = client.post(
        "/live/flights/lookup",
        json={"flight_number": "AA100", "date_local": date.today().isoformat()},
    )

    assert first.status_code == 200
    assert first.json()["data_source"] == "LIVE"
    assert [flight["destination_code"] for flight in first.json()["flights"]] == ["LAX", "SFO"]
    assert second.json()["data_source"] == "CACHED"
    assert second.json()["fetched_at"] == first.json()["fetched_at"]
    assert len(FakeAsyncClient.calls) == 1
    assert FakeAsyncClient.calls[0][1]["X-RapidAPI-Key"] == "fake-secret"


def test_empty_response_is_a_successful_no_flight_result(monkeypatch) -> None:
    FakeAsyncClient.payload = []
    FakeAsyncClient.status_code = 200
    monkeypatch.setattr("app.providers.live_flights.httpx.AsyncClient", FakeAsyncClient)
    client = _client(LiveFlightLookupService(AeroDataBoxProvider("fake-secret")))

    response = client.post(
        "/live/flights/lookup",
        json={"flight_number": "AA100", "date_local": date.today().isoformat()},
    )

    assert response.status_code == 200
    assert response.json()["flights"] == []
    assert response.json()["data_source"] == "LIVE"


@pytest.mark.parametrize(
    ("flight_number", "date_local"),
    [
        ("A", "2026-12-27"),
        ("AA-100", "2026-12-27"),
        ("AA100", "not-a-date"),
    ],
)
def test_invalid_input_is_rejected_before_provider_call(flight_number, date_local) -> None:
    class NeverCalledService:
        async def lookup(self, *_args):
            pytest.fail("Invalid input must not call AeroDataBox")

    response = _client(NeverCalledService()).post(
        "/live/flights/lookup",
        json={"flight_number": flight_number, "date_local": date_local},
    )
    assert response.status_code == 422


def test_missing_key_is_clear_and_never_calls_http(monkeypatch) -> None:
    def fail_client(**_kwargs):
        pytest.fail("A missing key must not make an HTTP call")

    monkeypatch.setattr("app.providers.live_flights.httpx.AsyncClient", fail_client)
    client = _client(LiveFlightLookupService(AeroDataBoxProvider(None)))

    response = client.post(
        "/live/flights/lookup",
        json={"flight_number": "AA100", "date_local": date.today().isoformat()},
    )
    assert response.status_code == 503
    assert "not configured" in response.json()["error"]["message"]


def test_quota_and_timeout_errors_are_mapped_safely() -> None:
    class FailingService:
        def __init__(self, error):
            self.error = error

        async def lookup(self, *_args):
            raise self.error

    request = {"flight_number": "AA100", "date_local": date.today().isoformat()}
    quota = _client(FailingService(AeroDataBoxQuotaError("Quota exceeded"))).post(
        "/live/flights/lookup", json=request
    )
    timeout = _client(
        FailingService(AeroDataBoxUnavailableError("AeroDataBox did not respond in time."))
    ).post("/live/flights/lookup", json=request)

    assert quota.status_code == 429
    assert "Quota exceeded" in quota.json()["error"]["message"]
    assert timeout.status_code == 503
    assert "respond in time" in timeout.json()["error"]["message"]


def test_live_lookup_endpoint_rate_limits_each_authenticated_user(monkeypatch) -> None:
    class AlwaysEmptyService:
        async def lookup(self, *_args):
            from datetime import UTC, datetime

            from app.services.live_flights import LiveFlightLookupResult

            return LiveFlightLookupResult([], "LIVE", datetime.now(UTC))

    monkeypatch.setattr(
        live_flights_api,
        "_rate_limiter",
        PerUserRateLimiter(requests=1, window_seconds=60),
    )
    client = _client(AlwaysEmptyService())
    request = {"flight_number": "AA100", "date_local": date.today().isoformat()}

    first = client.post("/live/flights/lookup", json=request)
    second = client.post("/live/flights/lookup", json=request)

    assert first.status_code == 200
    assert second.status_code == 429
    assert int(second.headers["retry-after"]) > 0
