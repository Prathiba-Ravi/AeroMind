from uuid import UUID

from pydantic import AwareDatetime, BaseModel, ConfigDict


class AlertRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    journey_id: UUID | None
    disruption_event_id: UUID | None
    title: str
    message: str
    read_at: AwareDatetime | None
    created_at: AwareDatetime


__all__ = ["AlertRead"]
