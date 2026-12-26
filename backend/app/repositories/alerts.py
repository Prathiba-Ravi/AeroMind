from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Alert


class AlertRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def list_for_user(self, user_id: UUID) -> list[Alert]:
        result = await self._session.scalars(
            select(Alert)
            .where(Alert.user_id == user_id)
            .order_by(Alert.created_at.desc(), Alert.id)
        )
        return list(result.all())

    async def get_for_user(self, alert_id: UUID, user_id: UUID) -> Alert | None:
        return await self._session.scalar(
            select(Alert).where(Alert.id == alert_id, Alert.user_id == user_id)
        )

    async def add(self, alert: Alert) -> None:
        self._session.add(alert)
        await self._session.flush()

    async def commit(self) -> None:
        await self._session.commit()
