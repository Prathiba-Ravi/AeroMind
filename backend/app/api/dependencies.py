from typing import Annotated

from fastapi import Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_db
from app.providers.flights import FlightDataProvider, MockProvider


def get_flight_data_provider(
    session: Annotated[AsyncSession, Depends(get_db)],
) -> FlightDataProvider:
    return MockProvider(session)
