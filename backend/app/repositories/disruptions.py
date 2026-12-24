from sqlalchemy.ext.asyncio import AsyncSession

from app.models import DisruptionEvent


class DisruptionEventRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def create(self, disruption: DisruptionEvent) -> DisruptionEvent:
        self._session.add(disruption)
        await self._session.flush()
        return disruption
