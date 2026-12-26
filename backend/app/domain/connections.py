from dataclasses import dataclass
from datetime import UTC, datetime

from app.models.enums import RiskLevel


@dataclass(frozen=True)
class ConnectionFlight:
    origin_airport_code: str
    destination_airport_code: str
    origin_country_code: str
    destination_country_code: str
    scheduled_departure_at: datetime
    scheduled_arrival_at: datetime
    estimated_departure_at: datetime | None = None
    estimated_arrival_at: datetime | None = None


@dataclass(frozen=True)
class ConnectionThresholds:
    domestic_mct_minutes: int = 45
    international_mct_minutes: int = 90
    tight_window_minutes: int = 30

    def __post_init__(self) -> None:
        if self.domestic_mct_minutes <= 0 or self.international_mct_minutes <= 0:
            raise ValueError("Minimum connection times must be positive")
        if self.tight_window_minutes < 0:
            raise ValueError("The tight connection window must not be negative")


@dataclass(frozen=True)
class ConnectionAssessment:
    buffer_minutes: float
    minimum_connection_minutes: int
    risk_level: RiskLevel
    minimum_connection_is_assumption: bool = True


DEFAULT_CONNECTION_THRESHOLDS = ConnectionThresholds()


def analyze_connection(
    inbound: ConnectionFlight,
    outbound: ConnectionFlight,
    thresholds: ConnectionThresholds = DEFAULT_CONNECTION_THRESHOLDS,
) -> ConnectionAssessment:
    if inbound.destination_airport_code != outbound.origin_airport_code:
        raise ValueError("Connecting flights must use the same transfer airport")

    times = (
        inbound.scheduled_departure_at,
        inbound.scheduled_arrival_at,
        inbound.estimated_departure_at,
        inbound.estimated_arrival_at,
        outbound.scheduled_departure_at,
        outbound.scheduled_arrival_at,
        outbound.estimated_departure_at,
        outbound.estimated_arrival_at,
    )
    if any(value is not None and value.utcoffset() is None for value in times):
        raise ValueError("Connection times must be timezone-aware")

    arrival = inbound.estimated_arrival_at or inbound.scheduled_arrival_at
    departure = outbound.estimated_departure_at or outbound.scheduled_departure_at
    buffer_minutes = (
        departure.astimezone(UTC) - arrival.astimezone(UTC)
    ).total_seconds() / 60

    is_international = (
        inbound.origin_country_code != inbound.destination_country_code
        or outbound.origin_country_code != outbound.destination_country_code
    )
    minimum_connection_minutes = (
        thresholds.international_mct_minutes
        if is_international
        else thresholds.domestic_mct_minutes
    )
    if buffer_minutes < 0:
        risk_level = RiskLevel.MISSED
    elif buffer_minutes < minimum_connection_minutes:
        risk_level = RiskLevel.AT_RISK
    elif buffer_minutes < minimum_connection_minutes + thresholds.tight_window_minutes:
        risk_level = RiskLevel.TIGHT
    else:
        risk_level = RiskLevel.SAFE

    return ConnectionAssessment(
        buffer_minutes=buffer_minutes,
        minimum_connection_minutes=minimum_connection_minutes,
        risk_level=risk_level,
    )


__all__ = [
    "ConnectionAssessment",
    "ConnectionFlight",
    "ConnectionThresholds",
    "DEFAULT_CONNECTION_THRESHOLDS",
    "analyze_connection",
]
