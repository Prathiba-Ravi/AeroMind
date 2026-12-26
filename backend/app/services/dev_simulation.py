from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from app.providers.flights import MockFlightDataProvider


class DevSimulationService:
    def __init__(self, session: AsyncSession, provider: MockFlightDataProvider) -> None:
        self._session = session
        self._provider = provider

    async def simulate_delay(self, flight_id: UUID) -> bool | None:
        simulated = await self._provider.simulate_disruption(flight_id)
        if simulated:
            await self._session.commit()
        return simulated
