from datetime import date
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query

from app.api.dependencies import get_flight_data_provider
from app.providers.flights import FlightDataProvider
from app.schemas.flights import FlightDetailRead, FlightSummaryRead

router = APIRouter(prefix="/flights", tags=["flights"])


@router.get("", response_model=list[FlightSummaryRead])
async def list_flights(
    provider: Annotated[FlightDataProvider, Depends(get_flight_data_provider)],
    origin: Annotated[
        str | None,
        Query(min_length=3, max_length=3, pattern=r"^[A-Za-z]{3}$"),
    ] = None,
    destination: Annotated[
        str | None,
        Query(min_length=3, max_length=3, pattern=r"^[A-Za-z]{3}$"),
    ] = None,
    flight_date: Annotated[date | None, Query(alias="date")] = None,
) -> list[FlightSummaryRead]:
    return await provider.list_flights(
        origin=origin,
        destination=destination,
        flight_date=flight_date,
    )


@router.get("/{flight_id}", response_model=FlightDetailRead)
async def get_flight(
    flight_id: UUID,
    provider: Annotated[FlightDataProvider, Depends(get_flight_data_provider)],
) -> FlightDetailRead:
    flight = await provider.get_flight(flight_id)
    if flight is None:
        raise HTTPException(status_code=404, detail="Flight not found")
    return flight
