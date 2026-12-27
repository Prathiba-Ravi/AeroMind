from datetime import datetime
from uuid import UUID, uuid4

from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.detection import DetectedChange
from app.models import Alert, DisruptionEvent, Flight, Journey
from app.realtime import alert_connections
from app.repositories.disruptions import DisruptionEventRepository
from app.schemas.alerts import AlertRead


class DisruptionEventService:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session
        self._repository = DisruptionEventRepository(session)

    async def record_snapshot_change(
        self,
        flight: Flight,
        snapshot_id: UUID,
        changes: list[DetectedChange],
        occurred_at: datetime,
    ) -> int:
        if not changes:
            return 0

        change_types = sorted({change.change_type for change in changes})
        details = "; ".join(change.summary for change in changes)
        summary = f"Snapshot change types: {', '.join(change_types)}. {details}"
        event = DisruptionEvent(
            id=uuid4(),
            flight_id=flight.id,
            dedupe_key=f"{flight.id}:{snapshot_id}",
            event_type="snapshot_change",
            summary=summary,
            occurred_at=occurred_at,
            data_source=flight.data_source,
        )
        persisted_event = await self._repository.create_if_new(event)
        if persisted_event is None:
            return 0

        journeys_by_user: dict[UUID, Journey] = {}
        for journey in await self._repository.list_journeys_for_flight(flight.id):
            journeys_by_user.setdefault(journey.user_id, journey)
        alerts_by_user: dict[UUID, Alert] = {}
        for journey in journeys_by_user.values():
            alert = Alert(
                user_id=journey.user_id,
                journey_id=journey.id,
                disruption_event_id=persisted_event.id,
                title=f"{flight.flight_number}: flight update",
                message=summary,
            )
            self._session.add(alert)
            alerts_by_user[journey.user_id] = alert

        await self._session.flush()
        await self._session.commit()
        for user_id, alert in alerts_by_user.items():
            await alert_connections.publish(
                user_id,
                {
                    "type": "alert.created",
                    "alert": AlertRead.model_validate(alert).model_dump(mode="json"),
                },
            )
        return 1
