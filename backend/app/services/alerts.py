from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from app.repositories.alerts import AlertRepository
from app.schemas.alerts import AlertRead


class AlertService:
    def __init__(self, session: AsyncSession) -> None:
        self._repository = AlertRepository(session)

    async def list_for_user(self, user_id: UUID) -> list[AlertRead]:
        alerts = await self._repository.list_for_user(user_id)
        return [AlertRead.model_validate(alert) for alert in alerts]

    async def mark_read(self, alert_id: UUID, user_id: UUID) -> AlertRead | None:
        alert = await self._repository.get_for_user(alert_id, user_id)
        if alert is None:
            return None
        if alert.read_at is None:
            alert.read_at = datetime.now(UTC)
            await self._repository.commit()
        return AlertRead.model_validate(alert)
