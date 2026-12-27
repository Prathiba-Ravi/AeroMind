from uuid import UUID

from pydantic import AwareDatetime, BaseModel

from app.models.enums import RiskLevel
from app.schemas.flights import FlightSummaryRead


class ConnectionAnalysisRead(BaseModel):
    inbound_sequence: int
    outbound_sequence: int
    buffer_minutes: float
    minimum_connection_minutes: int
    risk_level: RiskLevel
    minimum_connection_is_assumption: bool


class JourneyAnalysisRead(BaseModel):
    journey_id: UUID
    connections: list[ConnectionAnalysisRead]
    notice: str


class JourneyRescueOptionRead(BaseModel):
    flights: list[FlightSummaryRead]
    arrival_at: AwareDatetime
    stops: int
    data_completeness: int
    possible_not_confirmed_bookable: bool


class JourneyRescueConnectionRead(BaseModel):
    inbound_sequence: int
    outbound_sequence: int
    risk_level: RiskLevel
    options: list[JourneyRescueOptionRead]


class JourneyRescueRead(BaseModel):
    journey_id: UUID
    connections: list[JourneyRescueConnectionRead]
