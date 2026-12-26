from uuid import UUID

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, field_validator

from app.schemas.flights import FlightSummaryRead


class JourneyWrite(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    segments: list[UUID] = Field(min_length=1)

    @field_validator("name")
    @classmethod
    def strip_and_validate_name(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Journey name must not be blank")
        return value


class JourneySegmentRead(BaseModel):
    sequence_number: int
    flight: FlightSummaryRead


class JourneyRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str
    created_at: AwareDatetime
    segments: list[JourneySegmentRead]


__all__ = ["JourneyRead", "JourneySegmentRead", "JourneyWrite"]
