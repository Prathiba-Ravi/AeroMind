from uuid import UUID

from pydantic import BaseModel

from app.models.enums import FlightStatus


class SimulateDisruptionRequest(BaseModel):
    flight_id: UUID


class SimulateDisruptionRead(BaseModel):
    flight_id: UUID
    status: FlightStatus
    message: str


__all__ = ["SimulateDisruptionRead", "SimulateDisruptionRequest"]
