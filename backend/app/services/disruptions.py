from datetime import datetime
from uuid import uuid4

from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.detection import DetectedChange
from app.models import Alert, DisruptionEvent, Flight
from app.repositories.disruptions import DisruptionEventRepository


class DisruptionEventService:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session
        self._repository = DisruptionEventRepository(session)

    async def record_changes(
        self,
        flight: Flight,
        changes: list[DetectedChange],
        occurred_at: datetime,
    ) -> int:
        created_count = 0
        for change in changes:
            event = DisruptionEvent(
                id=uuid4(),
                flight_id=flight.id,
                dedupe_key=f"{flight.id}:{change.change_type}:{change.new_value}",
                event_type=change.change_type,
                summary=change.summary,
                occurred_at=occurred_at,
                data_source=flight.data_source,
            )
            persisted_event = await self._repository.create_if_new(event)
            if persisted_event is None:
                continue
            created_count += 1
            journeys = await self._repository.list_journeys_for_flight(flight.id)
            for journey in journeys:
                self._session.add(
                    Alert(
                        user_id=journey.user_id,
                        journey_id=journey.id,
                        disruption_event_id=persisted_event.id,
                        title=f"{flight.flight_number}: {change.change_type.replace('_', ' ')}",
                        message=change.summary,
                    )
                )

        if created_count:
            await self._session.commit()
        return created_count
