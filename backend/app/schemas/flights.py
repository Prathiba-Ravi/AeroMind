from decimal import Decimal
from uuid import UUID

from pydantic import AwareDatetime, BaseModel, ConfigDict

from app.models.enums import DataSource, FlightStatus


class AirportSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    iata_code: str
    name: str
    city: str
    timezone: str
    latitude: Decimal
    longitude: Decimal


class AirlineSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    code: str
    name: str


class FlightSnapshotRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    status: FlightStatus
    estimated_departure_at: AwareDatetime | None
    estimated_arrival_at: AwareDatetime | None
    data_source: DataSource
    fetched_at: AwareDatetime


class FlightSummaryRead(BaseModel):
    id: UUID
    flight_number: str
    airline: AirlineSummary
    origin: AirportSummary
    destination: AirportSummary
    scheduled_departure_at: AwareDatetime
    scheduled_arrival_at: AwareDatetime
    status: FlightStatus
    data_source: DataSource
    fetched_at: AwareDatetime | None


class FlightDetailRead(FlightSummaryRead):
    snapshots: list[FlightSnapshotRead]


__all__ = [
    "AirlineSummary",
    "AirportSummary",
    "FlightDetailRead",
    "FlightSnapshotRead",
    "FlightSummaryRead",
]
