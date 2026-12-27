from dataclasses import dataclass
from datetime import UTC, datetime
from time import monotonic

from app.providers.live_flights import AeroDataBoxProvider
from app.schemas.live_flights import LiveFlightRead

CACHE_TTL_SECONDS = 300


@dataclass(frozen=True)
class LiveFlightLookupResult:
    flights: list[LiveFlightRead]
    data_source: str
    fetched_at: datetime


class LiveFlightLookupService:
    def __init__(self, provider: AeroDataBoxProvider) -> None:
        self._provider = provider
        self._cache: dict[tuple[str, str], tuple[float, datetime, list[LiveFlightRead]]] = {}

    async def lookup(self, flight_number: str, date_local: str) -> LiveFlightLookupResult:
        key = (flight_number.upper(), date_local)
        now = monotonic()
        for stale_key, stale_value in tuple(self._cache.items()):
            if now - stale_value[0] >= CACHE_TTL_SECONDS:
                del self._cache[stale_key]
        cached = self._cache.get(key)
        if cached and now - cached[0] < CACHE_TTL_SECONDS:
            return LiveFlightLookupResult(cached[2], "CACHED", cached[1])

        flights = await self._provider.lookup(*key)
        fetched_at = datetime.now(UTC)
        self._cache[key] = (now, fetched_at, flights)
        return LiveFlightLookupResult(flights, "LIVE", fetched_at)
