from functools import lru_cache
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException

from app.api.dependencies import get_current_user
from app.core.config import get_settings
from app.core.rate_limit import PerUserRateLimiter
from app.models import User
from app.providers.live_flights import (
    AeroDataBoxError,
    AeroDataBoxProvider,
    AeroDataBoxQuotaError,
)
from app.schemas.live_flights import LiveFlightLookupRead, LiveFlightLookupRequest
from app.services.live_flights import LiveFlightLookupService

router = APIRouter(prefix="/live/flights", tags=["live flights"])
_rate_limiter = PerUserRateLimiter(requests=10, window_seconds=60)


@lru_cache(maxsize=1)
def get_live_flight_lookup_service() -> LiveFlightLookupService:
    settings = get_settings()
    return LiveFlightLookupService(
        AeroDataBoxProvider(settings.aerodatabox_api_key, settings.aerodatabox_timeout_seconds)
    )


@router.post("/lookup", response_model=LiveFlightLookupRead)
async def lookup_live_flights(
    request: LiveFlightLookupRequest,
    user: Annotated[User, Depends(get_current_user)],
    service: Annotated[LiveFlightLookupService, Depends(get_live_flight_lookup_service)],
) -> LiveFlightLookupRead:
    retry_after = _rate_limiter.check(user.id)
    if retry_after is not None:
        raise HTTPException(
            status_code=429,
            detail="Live flight lookup limit reached. Wait before searching again.",
            headers={"Retry-After": str(retry_after)},
        )
    try:
        result = await service.lookup(request.flight_number, request.date_local.isoformat())
    except AeroDataBoxQuotaError as exc:
        raise HTTPException(status_code=429, detail=str(exc)) from exc
    except AeroDataBoxError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    return LiveFlightLookupRead(
        flights=result.flights,
        data_source=result.data_source,
        fetched_at=result.fetched_at.isoformat(),
    )
