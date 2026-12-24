from enum import StrEnum


class DataSource(StrEnum):
    MOCK = "MOCK"
    LIVE = "LIVE"
    CACHED = "CACHED"
    UNAVAILABLE = "UNAVAILABLE"


class FlightStatus(StrEnum):
    SCHEDULED = "scheduled"
    DELAYED = "delayed"
    CANCELLED = "cancelled"
    BOARDING = "boarding"
    DEPARTED = "departed"
    LANDED = "landed"
    DIVERTED = "diverted"


class RiskLevel(StrEnum):
    SAFE = "SAFE"
    TIGHT = "TIGHT"
    AT_RISK = "AT_RISK"
    MISSED = "MISSED"


class MessageRole(StrEnum):
    USER = "user"
    ASSISTANT = "assistant"
    SYSTEM = "system"
