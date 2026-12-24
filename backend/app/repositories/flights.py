from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Flight, FlightSnapshot


class FlightRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def create(self, flight: Flight) -> Flight:
        self._session.add(flight)
        await self._session.flush()
        return flight

    async def get(self, flight_id: UUID) -> Flight | None:
        return await self._session.get(Flight, flight_id)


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
