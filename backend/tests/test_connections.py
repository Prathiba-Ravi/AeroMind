from datetime import UTC, datetime, timedelta, timezone

import pytest

from app.domain.connections import (
    ConnectionFlight,
    ConnectionThresholds,
    analyze_connection,
)
from app.models.enums import RiskLevel


def flight(
    origin: str,
    destination: str,
    origin_country: str,
    destination_country: str,
    departure_at: datetime,
    arrival_at: datetime,
    *,
    estimated_departure_at: datetime | None = None,
    estimated_arrival_at: datetime | None = None,
) -> ConnectionFlight:
    return ConnectionFlight(
        origin_airport_code=origin,
        destination_airport_code=destination,
        origin_country_code=origin_country,
        destination_country_code=destination_country,
        scheduled_departure_at=departure_at,
        scheduled_arrival_at=arrival_at,
        estimated_departure_at=estimated_departure_at,
        estimated_arrival_at=estimated_arrival_at,
    )


def analyze_with_buffer(buffer_minutes: int) -> RiskLevel:
    arrival = datetime(2027, 1, 1, 10, tzinfo=UTC)
    inbound = flight("JFK", "ORD", "US", "US", arrival, arrival)
    outbound = flight(
        "ORD",
        "LAX",
        "US",
        "US",
        arrival + timedelta(minutes=buffer_minutes),
        arrival + timedelta(hours=2),
    )
    return analyze_connection(inbound, outbound).risk_level


@pytest.mark.parametrize(
    ("buffer_minutes", "expected"),
    [
        (-1, RiskLevel.MISSED),
        (0, RiskLevel.AT_RISK),
        (44, RiskLevel.AT_RISK),
        (45, RiskLevel.TIGHT),
        (74, RiskLevel.TIGHT),
        (75, RiskLevel.SAFE),
    ],
)
def test_domestic_risk_boundaries(buffer_minutes: int, expected: RiskLevel) -> None:
    assert analyze_with_buffer(buffer_minutes) is expected


def test_international_connection_uses_configured_assumption() -> None:
    arrival = datetime(2027, 1, 1, 10, tzinfo=UTC)
    inbound = flight("LHR", "JFK", "GB", "US", arrival, arrival)
    outbound = flight(
        "JFK",
        "LAX",
        "US",
        "US",
        arrival + timedelta(minutes=90),
        arrival + timedelta(hours=3),
    )

    result = analyze_connection(inbound, outbound)

    assert result.minimum_connection_minutes == 90
    assert result.minimum_connection_is_assumption
    assert result.risk_level is RiskLevel.TIGHT


def test_connection_buffer_uses_instants_across_midnight_and_timezones() -> None:
    inbound = flight(
        "JFK",
        "ORD",
        "US",
        "US",
        datetime(2027, 1, 1, 20, tzinfo=timezone(timedelta(hours=-5))),
        datetime(2027, 1, 1, 23, 30, tzinfo=timezone(timedelta(hours=-5))),
    )
    outbound = flight(
        "ORD",
        "LAX",
        "US",
        "US",
        datetime(2027, 1, 1, 21, tzinfo=timezone(timedelta(hours=-8))),
        datetime(2027, 1, 2, 1, tzinfo=timezone(timedelta(hours=-8))),
    )

    result = analyze_connection(inbound, outbound)

    assert result.buffer_minutes == 30
    assert result.risk_level is RiskLevel.AT_RISK


def test_connection_prefers_estimates_and_falls_back_to_schedule() -> None:
    arrival = datetime(2027, 1, 1, 10, tzinfo=UTC)
    inbound = flight(
        "JFK",
        "ORD",
        "US",
        "US",
        arrival,
        arrival + timedelta(hours=2),
        estimated_arrival_at=arrival + timedelta(hours=3),
    )
    outbound = flight(
        "ORD",
        "LAX",
        "US",
        "US",
        arrival + timedelta(hours=4),
        arrival + timedelta(hours=7),
    )

    result = analyze_connection(
        inbound,
        outbound,
        ConnectionThresholds(domestic_mct_minutes=60),
    )

    assert result.buffer_minutes == 60
    assert result.risk_level is RiskLevel.TIGHT

    scheduled_only = analyze_connection(
        flight(
            "JFK",
            "ORD",
            "US",
            "US",
            arrival,
            arrival + timedelta(hours=2),
        ),
        outbound,
    )
    assert scheduled_only.buffer_minutes == 120
    assert scheduled_only.risk_level is RiskLevel.SAFE


def test_connection_rejects_naive_times_and_different_transfer_airports() -> None:
    naive = datetime(2027, 1, 1, 10)
    aware = naive.replace(tzinfo=UTC)
    inbound = flight("JFK", "ORD", "US", "US", naive, aware)
    outbound = flight("LAX", "SFO", "US", "US", aware, aware)

    with pytest.raises(ValueError, match="same transfer airport"):
        analyze_connection(inbound, outbound)

    connected = flight("ORD", "LAX", "US", "US", aware, aware)
    with pytest.raises(ValueError, match="timezone-aware"):
        analyze_connection(inbound, connected)
