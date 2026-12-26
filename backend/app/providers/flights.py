from datetime import UTC, date, datetime, time, timedelta
from typing import Protocol
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models import Airport, Flight
from app.schemas.flights import (
    AirlineSummary,
    AirportSummary,
    FlightDetailRead,
    FlightSnapshotRead,
    FlightSummaryRead,
)


class FlightDataProvider(Protocol):
    async def list_flights(
        self,
        *,
        origin: str | None = None,
        destination: str | None = None,
        flight_date: date | None = None,
    ) -> list[FlightSummaryRead]: ...

    async def get_flight(self, flight_id: UUID) -> FlightDetailRead | None: ...


class MockProvider:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def list_flights(
        self,
        *,
        origin: str | None = None,
        destination: str | None = None,
        flight_date: date | None = None,
    ) -> list[FlightSummaryRead]:
        statement = (
            select(Flight)
            .options(
                selectinload(Flight.airline),
                selectinload(Flight.origin_airport),
                selectinload(Flight.destination_airport),
                selectinload(Flight.snapshots),
            )
            .order_by(Flight.scheduled_departure_at, Flight.id)
        )
        if origin is not None:
            statement = statement.where(
                Flight.origin_airport.has(Airport.iata_code == origin.upper())
            )
        if destination is not None:
            statement = statement.where(
                Flight.destination_airport.has(Airport.iata_code == destination.upper())
            )
        if flight_date is not None:
            start = datetime.combine(flight_date, time.min, tzinfo=UTC)
            end = start + timedelta(days=1)
            statement = statement.where(
                Flight.scheduled_departure_at >= start,
                Flight.scheduled_departure_at < end,
            )

        flights = (await self._session.scalars(statement)).all()
        return [self._summary(flight) for flight in flights]

    async def get_flight(self, flight_id: UUID) -> FlightDetailRead | None:
        statement = (
            select(Flight)
            .where(Flight.id == flight_id)
            .options(
                selectinload(Flight.airline),
                selectinload(Flight.origin_airport),
                selectinload(Flight.destination_airport),
                selectinload(Flight.snapshots),
            )
        )
        flight = await self._session.scalar(statement)
        if flight is None:
            return None
        snapshots = sorted(
            flight.snapshots,
            key=lambda snapshot: (snapshot.fetched_at, snapshot.id),
        )
        return FlightDetailRead(
            **self._summary(flight).model_dump(),
            snapshots=[FlightSnapshotRead.model_validate(snapshot) for snapshot in snapshots],
        )

    @staticmethod
    def _summary(flight: Flight) -> FlightSummaryRead:
        latest_snapshot = max(
            flight.snapshots,
            key=lambda snapshot: (snapshot.fetched_at, snapshot.id),
            default=None,
        )
        return FlightSummaryRead(
            id=flight.id,
            flight_number=flight.flight_number,
            airline=AirlineSummary.model_validate(flight.airline),
            origin=AirportSummary.model_validate(flight.origin_airport),
            destination=AirportSummary.model_validate(flight.destination_airport),
            scheduled_departure_at=flight.scheduled_departure_at,
            scheduled_arrival_at=flight.scheduled_arrival_at,
            status=flight.status,
            data_source=latest_snapshot.data_source if latest_snapshot else flight.data_source,
            fetched_at=latest_snapshot.fetched_at if latest_snapshot else None,
        )
