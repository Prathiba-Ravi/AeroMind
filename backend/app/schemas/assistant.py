from typing import Literal
from uuid import UUID

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, field_validator

from app.models.enums import MessageRole

ASSISTANT_NOTICE = (
    "This response is informational; any travel options mentioned are possible only "
    "and are not confirmed bookable."
)


class FactItem(BaseModel):
    reference_id: str
    kind: Literal["flight", "connection", "alert"]
    source_id: UUID | None
    summary: str
    data: dict[str, str | int | float | bool | None]


class FactsBundle(BaseModel):
    journey_id: UUID | None
    facts: list[FactItem]


class AssistantAsk(BaseModel):
    message: str = Field(min_length=1, max_length=4000)
    journey_id: UUID | None = None

    @field_validator("message")
    @classmethod
    def strip_and_validate_message(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Message must not be blank")
        return value


class AssistantAnswerRead(BaseModel):
    journey_id: UUID | None
    answer: str
    references: list[FactItem]
    created_at: AwareDatetime
    notice: str


class AssistantHistoryItemRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    journey_id: UUID | None
    role: MessageRole
    content: str
    fact_references: list[dict[str, object]]
    created_at: AwareDatetime
    notice: str | None = None
