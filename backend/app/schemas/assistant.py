from typing import Literal
from uuid import UUID

from pydantic import BaseModel


class FactItem(BaseModel):
    reference_id: str
    kind: Literal["flight", "connection", "alert"]
    source_id: UUID | None
    summary: str
    data: dict[str, str | int | float | bool | None]


class FactsBundle(BaseModel):
    journey_id: UUID
    facts: list[FactItem]
