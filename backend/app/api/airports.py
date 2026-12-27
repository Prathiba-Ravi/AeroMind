from typing import Annotated

from fastapi import APIRouter, Depends, Query

from app.api.dependencies import get_flight_data_provider
from app.providers.flights import FlightDataProvider
from app.schemas.flights import AirportSummary

router = APIRouter(prefix="/airports", tags=["airports"])


@router.get("", response_model=list[AirportSummary])
async def list_airports(
    provider: Annotated[FlightDataProvider, Depends(get_flight_data_provider)],
    q: Annotated[str | None, Query(max_length=80)] = None,
    limit: Annotated[int, Query(ge=1, le=50)] = 15,
) -> list[AirportSummary]:
    return await provider.list_airports(query=q, limit=limit)
