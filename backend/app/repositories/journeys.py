from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models import Flight, Journey, JourneySegment


def _journey_load_options():
    flight = selectinload(Journey.segments).selectinload(JourneySegment.flight)
    return (
        flight.selectinload(Flight.airline),
        flight.selectinload(Flight.origin_airport),
        flight.selectinload(Flight.destination_airport),
        flight.selectinload(Flight.snapshots),
    )


def _flight_load_options():
    return (
        selectinload(Flight.airline),
        selectinload(Flight.origin_airport),
        selectinload(Flight.destination_airport),
        selectinload(Flight.snapshots),
    )


class JourneyRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def list_for_user(self, user_id: UUID) -> list[Journey]:
        result = await self._session.scalars(
            select(Journey)
            .where(Journey.user_id == user_id)
            .options(*_journey_load_options())
            .order_by(Journey.created_at.desc(), Journey.id)
        )
        return list(result.all())

    async def get_for_user(self, journey_id: UUID, user_id: UUID) -> Journey | None:
        return await self._session.scalar(
            select(Journey)
            .where(Journey.id == journey_id, Journey.user_id == user_id)
            .options(*_journey_load_options())
        )

    async def get_flights(self, flight_ids: list[UUID]) -> list[Flight]:
        result = await self._session.scalars(
            select(Flight)
            .where(Flight.id.in_(flight_ids))
            .options(*_flight_load_options())
        )
        return list(result.all())

    async def add(self, journey: Journey) -> None:
        self._session.add(journey)
        await self._session.flush()

    async def delete(self, journey: Journey) -> None:
        await self._session.delete(journey)
        await self._session.flush()

    async def commit(self) -> None:
        await self._session.commit()
