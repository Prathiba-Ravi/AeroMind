from uuid import UUID

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import load_only

from app.models import DisruptionEvent, Journey, JourneySegment


class DisruptionEventRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def create(self, disruption: DisruptionEvent) -> DisruptionEvent:
        self._session.add(disruption)
        await self._session.flush()
        return disruption

    async def create_if_new(self, disruption: DisruptionEvent) -> DisruptionEvent | None:
        statement = (
            insert(DisruptionEvent)
            .values(
                id=disruption.id,
                flight_id=disruption.flight_id,
                dedupe_key=disruption.dedupe_key,
                event_type=disruption.event_type,
                summary=disruption.summary,
                occurred_at=disruption.occurred_at,
                data_source=disruption.data_source,
            )
            .on_conflict_do_nothing(index_elements=[DisruptionEvent.dedupe_key])
            .returning(DisruptionEvent)
        )
        return (await self._session.scalars(statement)).one_or_none()

    async def list_journeys_for_flight(self, flight_id: UUID) -> list[Journey]:
        result = await self._session.scalars(
            select(Journey)
            .join(JourneySegment, JourneySegment.journey_id == Journey.id)
            .where(JourneySegment.flight_id == flight_id)
            .options(load_only(Journey.id, Journey.user_id))
            .distinct()
            .order_by(Journey.id)
        )
        return list(result.all())
