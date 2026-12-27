from datetime import UTC, date, datetime
from uuid import UUID, uuid4

from fastapi.testclient import TestClient

from app.api.dependencies import get_flight_data_provider
from app.main import app
from app.models.enums import DataSource, FlightStatus
from app.schemas.flights import (
    AirlineSummary,
    AirportSummary,
    FlightDetailRead,
    FlightSnapshotRead,
    FlightSummaryRead,
)


class StubProvider:
    def __init__(self) -> None:
        self.flights = [sample_flight()]
        self.requested_filters: dict[str, str | date | None] | None = None

    async def list_flights(
        self,
        *,
        origin: str | None = None,
        destination: str | None = None,
        flight_date: date | None = None,
    ) -> list[FlightSummaryRead]:
        self.requested_filters = {
            "origin": origin,
            "destination": destination,
            "flight_date": flight_date,
        }
        return self.flights

    async def get_flight(self, flight_id: UUID) -> FlightDetailRead | None:
        if flight_id != self.flights[0].id:
            return None
        return FlightDetailRead(
            **self.flights[0].model_dump(),
            snapshots=[
                FlightSnapshotRead(
                    id=uuid4(),
                    status=FlightStatus.SCHEDULED,
                    estimated_departure_at=None,
                    estimated_arrival_at=None,
                    data_source=DataSource.MOCK,
                    fetched_at=datetime(2027, 1, 1, 5, tzinfo=UTC),
                )
            ],
        )


def sample_flight() -> FlightSummaryRead:
    return FlightSummaryRead(
        id=uuid4(),
        flight_number="SMP1-001",
        airline=AirlineSummary(code="SMP1", name="Nimbus Sample Air"),
        origin=AirportSummary(
            iata_code="JFK",
            name="John F. Kennedy International Airport",
            city="New York",
            country_code="US",
            timezone="America/New_York",
            latitude="40.6413",
            longitude="-73.7781",
        ),
        destination=AirportSummary(
            iata_code="LAX",
            name="Los Angeles International Airport",
            city="Los Angeles",
            country_code="US",
            timezone="America/Los_Angeles",
            latitude="33.9416",
            longitude="-118.4085",
        ),
        scheduled_departure_at=datetime(2027, 1, 1, 6, tzinfo=UTC),
        scheduled_arrival_at=datetime(2027, 1, 1, 12, tzinfo=UTC),
        status=FlightStatus.SCHEDULED,
        data_source=DataSource.MOCK,
        fetched_at=datetime(2027, 1, 1, 5, tzinfo=UTC),
    )


def test_list_flights_passes_filters_and_returns_source() -> None:
    provider = StubProvider()
    app.dependency_overrides[get_flight_data_provider] = lambda: provider
    try:
        response = TestClient(app).get(
            "/flights",
            params={"origin": "jfk", "destination": "LAX", "date": "2027-01-01"},
        )
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 200
    assert provider.requested_filters == {
        "origin": "jfk",
        "destination": "LAX",
        "flight_date": date(2027, 1, 1),
    }
    assert response.json()[0]["data_source"] == "MOCK"
    assert response.json()[0]["fetched_at"] == "2027-01-01T05:00:00Z"


def test_flight_detail_includes_snapshot_history() -> None:
    provider = StubProvider()
    app.dependency_overrides[get_flight_data_provider] = lambda: provider
    try:
        response = TestClient(app).get(f"/flights/{provider.flights[0].id}")
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 200
    assert response.json()["snapshots"][0]["data_source"] == "MOCK"


def test_missing_flight_returns_404() -> None:
    provider = StubProvider()
    app.dependency_overrides[get_flight_data_provider] = lambda: provider
    try:
        response = TestClient(app).get(f"/flights/{uuid4()}")
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 404
    assert response.json() == {
        "error": {
            "code": "not_found",
            "message": "Flight not found",
            "details": None,
        }
    }
