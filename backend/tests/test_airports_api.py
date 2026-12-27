from collections.abc import Callable
from decimal import Decimal

from fastapi.testclient import TestClient
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.api.dependencies import get_flight_data_provider
from app.main import app
from app.models import Airport
from app.providers.flights import MockProvider
from app.schemas.flights import AirportSummary


class StubAirportProvider:
    def __init__(self) -> None:
        self.requested_query: str | None = None
        self.requested_limit: int | None = None
        self.airports = [
            AirportSummary(
                iata_code="JFK",
                name="John F. Kennedy International Airport",
                city="New York",
                country_code="US",
                timezone="America/New_York",
                latitude=Decimal("40.6413"),
                longitude=Decimal("-73.7781"),
            ),
            AirportSummary(
                iata_code="LHR",
                name="London Heathrow Airport",
                city="London",
                country_code="GB",
                timezone="Europe/London",
                latitude=Decimal("51.4700"),
                longitude=Decimal("-0.4543"),
            ),
        ]

    async def list_airports(
        self,
        *,
        query: str | None = None,
        limit: int = 15,
    ) -> list[AirportSummary]:
        self.requested_query = query
        self.requested_limit = limit
        return self.airports[:limit]


def test_list_airports_passes_query_and_limit() -> None:
    provider = StubAirportProvider()
    app.dependency_overrides[get_flight_data_provider] = lambda: provider
    try:
        response = TestClient(app).get("/airports", params={"q": "lon", "limit": 5})
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 200
    assert provider.requested_query == "lon"
    assert provider.requested_limit == 5
    body = response.json()
    assert len(body) == 2
    assert body[0]["iata_code"] == "JFK"
    assert body[1]["timezone"] == "Europe/London"


def test_list_airports_rejects_invalid_limit_with_error_envelope() -> None:
    provider = StubAirportProvider()
    app.dependency_overrides[get_flight_data_provider] = lambda: provider
    try:
        response = TestClient(app).get("/airports", params={"limit": 100})
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 422
    payload = response.json()
    assert payload["error"]["code"] == "validation_error"


def test_mock_provider_list_airports_searches_code_city_and_name(
    isolated_test_database: Callable[
        [Callable[[async_sessionmaker[AsyncSession]], object]], None
    ],
) -> None:
    async def run(session_factory: async_sessionmaker[AsyncSession]) -> None:
        async with session_factory() as session:
            session.add_all(
                [
                    Airport(
                        iata_code="DXB",
                        name="Dubai International Airport",
                        city="Dubai",
                        country_code="AE",
                        timezone="Asia/Dubai",
                        latitude=Decimal("25.2532"),
                        longitude=Decimal("55.3657"),
                    ),
                    Airport(
                        iata_code="HND",
                        name="Haneda Airport",
                        city="Tokyo",
                        country_code="JP",
                        timezone="Asia/Tokyo",
                        latitude=Decimal("35.5494"),
                        longitude=Decimal("139.7798"),
                    ),
                    Airport(
                        iata_code="SIN",
                        name="Singapore Changi Airport",
                        city="Singapore",
                        country_code="SG",
                        timezone="Asia/Singapore",
                        latitude=Decimal("1.3644"),
                        longitude=Decimal("103.9915"),
                    ),
                ]
            )
            await session.flush()

            provider = MockProvider(session)
            by_code = await provider.list_airports(query="dxb")
            by_city = await provider.list_airports(query="tokyo")
            by_name = await provider.list_airports(query="changi")
            limited = await provider.list_airports(limit=2)

            assert [a.iata_code for a in by_code] == ["DXB"]
            assert [a.iata_code for a in by_city] == ["HND"]
            assert [a.iata_code for a in by_name] == ["SIN"]
            assert len(limited) == 2

    isolated_test_database(run)
