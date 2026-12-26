from __future__ import annotations

from decimal import Decimal
from uuid import UUID

from pydantic import AwareDatetime, BaseModel, ConfigDict

from app.models import Flight
from app.models.enums import DataSource, FlightStatus


class AirportSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    iata_code: str
    name: str
    city: str
    country_code: str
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
    estimated_departure_at: AwareDatetime | None = None
    estimated_arrival_at: AwareDatetime | None = None
    status: FlightStatus
    data_source: DataSource
    fetched_at: AwareDatetime | None

    @classmethod
    def from_flight(cls, flight: Flight) -> FlightSummaryRead:
        latest_snapshot = max(
            flight.snapshots,
            key=lambda snapshot: (snapshot.fetched_at, snapshot.id),
            default=None,
        )
        return cls(
            id=flight.id,
            flight_number=flight.flight_number,
            airline=AirlineSummary.model_validate(flight.airline),
            origin=AirportSummary.model_validate(flight.origin_airport),
            destination=AirportSummary.model_validate(flight.destination_airport),
            scheduled_departure_at=flight.scheduled_departure_at,
            scheduled_arrival_at=flight.scheduled_arrival_at,
            estimated_departure_at=(
                latest_snapshot.estimated_departure_at if latest_snapshot else None
            ),
            estimated_arrival_at=latest_snapshot.estimated_arrival_at if latest_snapshot else None,
            status=flight.status,
            data_source=latest_snapshot.data_source if latest_snapshot else flight.data_source,
            fetched_at=latest_snapshot.fetched_at if latest_snapshot else None,
        )


class FlightDetailRead(FlightSummaryRead):
    snapshots: list[FlightSnapshotRead]


__all__ = [
    "AirlineSummary",
    "AirportSummary",
    "FlightDetailRead",
    "FlightSnapshotRead",
    "FlightSummaryRead",
]
