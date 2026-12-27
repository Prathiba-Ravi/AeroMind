import re
from datetime import date

from pydantic import BaseModel, ConfigDict, field_validator, model_validator

_FLIGHT_NUMBER = re.compile(r"^[A-Z0-9]{2,3}\s?\d{1,4}[A-Z]?$")


class LiveFlightLookupRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    flight_number: str
    date_local: date

    @field_validator("flight_number", mode="before")
    @classmethod
    def normalize_flight_number(cls, value: object) -> object:
        return value.upper().replace(" ", "") if isinstance(value, str) else value

    @field_validator("flight_number")
    @classmethod
    def validate_flight_number(cls, value: str) -> str:
        if not _FLIGHT_NUMBER.fullmatch(value):
            raise ValueError("Enter a flight number such as AA100 or UAL1234")
        return value

    @model_validator(mode="after")
    def validate_supported_date_range(self) -> "LiveFlightLookupRequest":
        today = date.today()
        if abs((self.date_local - today).days) > 365:
            raise ValueError("Date must be within 365 days of today")
        return self


class LiveFlightRead(BaseModel):
    flight_number: str | None = None
    airline: str | None = None
    status: str | None = None
    origin_code: str | None = None
    origin_name: str | None = None
    destination_code: str | None = None
    destination_name: str | None = None
    scheduled_departure: str | None = None
    estimated_departure: str | None = None
    actual_departure: str | None = None
    scheduled_arrival: str | None = None
    estimated_arrival: str | None = None
    actual_arrival: str | None = None


class LiveFlightLookupRead(BaseModel):
    flights: list[LiveFlightRead]
    data_source: str
    fetched_at: str
