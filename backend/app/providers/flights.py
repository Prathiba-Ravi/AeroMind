from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta
from typing import Protocol
from uuid import UUID

from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models import Airport, Flight
from app.models.enums import DataSource, FlightStatus
from app.schemas.flights import (
    AirportSummary,
    FlightDetailRead,
    FlightSnapshotRead,
    FlightSummaryRead,
)


@dataclass(frozen=True)
class ProviderFlightState:
    status: FlightStatus
    estimated_departure_at: datetime | None
    estimated_arrival_at: datetime | None
    data_source: DataSource


class FlightDataProvider(Protocol):
    async def list_airports(
        self,
        *,
        query: str | None = None,
        limit: int = 15,
    ) -> list[AirportSummary]: ...

    async def list_flights(
        self,
        *,
        origin: str | None = None,
        destination: str | None = None,
        flight_date: date | None = None,
    ) -> list[FlightSummaryRead]: ...

    async def get_flight(self, flight_id: UUID) -> FlightDetailRead | None: ...

    async def get_current_state(self, flight_id: UUID) -> ProviderFlightState | None: ...


class MockFlightDataProvider(FlightDataProvider, Protocol):
    async def simulate_disruption(self, flight_id: UUID) -> bool | None: ...


class MockProvider:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def list_airports(
        self,
        *,
        query: str | None = None,
        limit: int = 15,
    ) -> list[AirportSummary]:
        statement = select(Airport).order_by(Airport.iata_code)
        cleaned = query.strip() if query else ""
        if cleaned:
            escaped = (
                cleaned.replace("\\", "\\\\")
                .replace("%", "\\%")
                .replace("_", "\\_")
            )
            pattern = f"%{escaped}%"
            statement = statement.where(
                or_(
                    Airport.iata_code.ilike(pattern, escape="\\"),
                    Airport.city.ilike(pattern, escape="\\"),
                    Airport.name.ilike(pattern, escape="\\"),
                )
            )
        statement = statement.limit(limit)
        airports = (await self._session.scalars(statement)).all()
        return [AirportSummary.model_validate(airport) for airport in airports]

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
        return [FlightSummaryRead.from_flight(flight) for flight in flights]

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
            **FlightSummaryRead.from_flight(flight).model_dump(),
            snapshots=[FlightSnapshotRead.model_validate(snapshot) for snapshot in snapshots],
        )

    async def get_current_state(self, flight_id: UUID) -> ProviderFlightState | None:
        flight = await self._session.scalar(
            select(Flight)
            .where(Flight.id == flight_id)
            .options(selectinload(Flight.snapshots))
        )
        if flight is None:
            return None

        latest_snapshot = max(
            flight.snapshots,
            key=lambda snapshot: (snapshot.fetched_at, snapshot.id),
            default=None,
        )
        if latest_snapshot is not None and latest_snapshot.status is flight.status:
            return ProviderFlightState(
                status=latest_snapshot.status,
                estimated_departure_at=latest_snapshot.estimated_departure_at,
                estimated_arrival_at=latest_snapshot.estimated_arrival_at,
                data_source=latest_snapshot.data_source,
            )

        if flight.status is FlightStatus.DELAYED:
            delay = timedelta(minutes=30)
            estimated_departure_at = flight.scheduled_departure_at + delay
            estimated_arrival_at = flight.scheduled_arrival_at + delay
        else:
            estimated_departure_at = None
            estimated_arrival_at = None
        return ProviderFlightState(
            status=flight.status,
            estimated_departure_at=estimated_departure_at,
            estimated_arrival_at=estimated_arrival_at,
            data_source=flight.data_source,
        )

    async def simulate_disruption(self, flight_id: UUID) -> bool | None:
        flight = await self._session.get(Flight, flight_id)
        if flight is None:
            return None
        if flight.data_source is not DataSource.MOCK or flight.status is not FlightStatus.SCHEDULED:
            return False
        flight.status = FlightStatus.DELAYED
        await self._session.flush()
        return True
