from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models import Flight, FlightSnapshot, JourneySegment


class FlightRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def create(self, flight: Flight) -> Flight:
        self._session.add(flight)
        await self._session.flush()
        return flight

    async def get(self, flight_id: UUID) -> Flight | None:
        return await self._session.get(Flight, flight_id)

    async def list_in_journeys(self) -> list[Flight]:
        result = await self._session.scalars(
            select(Flight)
            .join(JourneySegment, JourneySegment.flight_id == Flight.id)
            .options(selectinload(Flight.snapshots))
            .distinct()
            .order_by(Flight.scheduled_departure_at, Flight.id)
        )
        return list(result.all())


class FlightSnapshotRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def append(self, snapshot: FlightSnapshot) -> FlightSnapshot:
        self._session.add(snapshot)
        await self._session.flush()
        return snapshot

    async def list_for_flight(self, flight_id: UUID) -> list[FlightSnapshot]:
        result = await self._session.scalars(
            select(FlightSnapshot)
            .where(FlightSnapshot.flight_id == flight_id)
            .order_by(FlightSnapshot.fetched_at, FlightSnapshot.id)
        )
        return list(result.all())

    async def latest_for_flight(self, flight_id: UUID) -> FlightSnapshot | None:
        return await self._session.scalar(
            select(FlightSnapshot)
            .where(FlightSnapshot.flight_id == flight_id)
            .order_by(FlightSnapshot.fetched_at.desc(), FlightSnapshot.id.desc())
            .limit(1)
        )
