from datetime import UTC, datetime, timedelta
from uuid import uuid4

from app.domain.rescue import RescueFlight, RescueRequest, find_rescue_options
from app.models.enums import DataSource, FlightStatus


def rescue_flight(
    flight_number: str,
    origin: str,
    destination: str,
    departure_at: datetime,
    arrival_at: datetime,
    *,
    status: FlightStatus = FlightStatus.SCHEDULED,
    origin_country: str = "US",
    destination_country: str = "US",
    estimated_departure_at: datetime | None = None,
    estimated_arrival_at: datetime | None = None,
) -> RescueFlight:
    return RescueFlight(
        id=uuid4(),
        flight_number=flight_number,
        origin_airport_code=origin,
        destination_airport_code=destination,
        origin_country_code=origin_country,
        destination_country_code=destination_country,
        scheduled_departure_at=departure_at,
        scheduled_arrival_at=arrival_at,
        status=status,
        data_source=DataSource.MOCK,
        estimated_departure_at=estimated_departure_at,
        estimated_arrival_at=estimated_arrival_at,
    )


def test_rescue_accepts_exact_mct_and_rejects_a_shorter_layover() -> None:
    arrival = datetime(2027, 1, 1, 10, tzinfo=UTC)
    previous = rescue_flight(
        "INBOUND",
        "JFK",
        "ORD",
        arrival - timedelta(hours=2),
        arrival,
    )
    exact_mct = rescue_flight(
        "EXACT",
        "ORD",
        "LAX",
        arrival + timedelta(minutes=45),
        arrival + timedelta(hours=3),
    )
    short_layover = rescue_flight(
        "SHORT",
        "ORD",
        "LAX",
        arrival + timedelta(minutes=44),
        arrival + timedelta(hours=2),
    )

    options = find_rescue_options(
        [exact_mct, short_layover],
        RescueRequest("ORD", "LAX", arrival, previous),
    )

    assert [option.flights[0].flight_number for option in options] == ["EXACT"]
    assert options[0].possible_not_confirmed_bookable


def test_rescue_returns_no_options_when_no_feasible_route_exists() -> None:
    start = datetime(2027, 1, 1, 10, tzinfo=UTC)
    flights = [
        rescue_flight("A-B", "A", "B", start, start + timedelta(hours=1)),
        rescue_flight("C-D", "C", "D", start, start + timedelta(hours=1)),
    ]

    assert find_rescue_options(
        flights,
        RescueRequest("A", "D", start),
    ) == []


def test_rescue_excludes_cancelled_flights() -> None:
    start = datetime(2027, 1, 1, 10, tzinfo=UTC)
    cancelled = rescue_flight(
        "CANCELLED",
        "A",
        "D",
        start + timedelta(minutes=10),
        start + timedelta(hours=2),
        status=FlightStatus.CANCELLED,
    )

    assert find_rescue_options([cancelled], RescueRequest("A", "D", start)) == []


def test_rescue_uses_delayed_estimated_arrival_when_checking_connections() -> None:
    start = datetime(2027, 1, 1, 8, tzinfo=UTC)
    inbound = rescue_flight(
        "INBOUND",
        "A",
        "B",
        start,
        start + timedelta(hours=2),
        estimated_arrival_at=start + timedelta(hours=2, minutes=30),
    )
    onward = rescue_flight(
        "ONWARD",
        "B",
        "D",
        start + timedelta(hours=3),
        start + timedelta(hours=5),
    )

    options = find_rescue_options(
        [onward],
        RescueRequest("B", "D", start + timedelta(hours=2), inbound),
    )

    assert options == []


def test_rescue_handles_midnight_and_timezone_offsets() -> None:
    inbound_arrival = datetime(2027, 1, 1, 23, 30, tzinfo=UTC)
    previous = rescue_flight(
        "INBOUND",
        "A",
        "B",
        inbound_arrival - timedelta(hours=2),
        inbound_arrival,
    )
    onward = rescue_flight(
        "ONWARD",
        "B",
        "D",
        datetime(2027, 1, 2, 0, 15, tzinfo=UTC),
        datetime(2027, 1, 2, 2, 15, tzinfo=UTC),
    )

    options = find_rescue_options(
        [onward],
        RescueRequest("B", "D", inbound_arrival, previous),
    )

    assert len(options) == 1
    assert options[0].arrival_at == datetime(2027, 1, 2, 2, 15, tzinfo=UTC)


def test_rescue_ranks_arrival_then_stops_then_data_completeness() -> None:
    start = datetime(2027, 1, 1, 9, tzinfo=UTC)
    fast_complete = rescue_flight(
        "DIRECT-COMPLETE",
        "A",
        "D",
        start + timedelta(minutes=20),
        start + timedelta(hours=3),
        estimated_departure_at=start + timedelta(minutes=25),
        estimated_arrival_at=start + timedelta(hours=3),
    )
    fast_incomplete = rescue_flight(
        "DIRECT-INCOMPLETE",
        "A",
        "D",
        start + timedelta(minutes=30),
        start + timedelta(hours=3),
    )
    first_leg = rescue_flight(
        "A-B",
        "A",
        "B",
        start + timedelta(minutes=5),
        start + timedelta(hours=1),
    )
    second_leg = rescue_flight(
        "B-D",
        "B",
        "D",
        start + timedelta(hours=1, minutes=45),
        start + timedelta(hours=3),
    )
    later = rescue_flight(
        "DIRECT-LATER",
        "A",
        "D",
        start + timedelta(minutes=10),
        start + timedelta(hours=4),
    )

    options = find_rescue_options(
        [later, second_leg, fast_incomplete, first_leg, fast_complete],
        RescueRequest("A", "D", start),
    )

    assert [
        tuple(flight.flight_number for flight in option.flights) for option in options
    ] == [
        ("DIRECT-COMPLETE",),
        ("DIRECT-INCOMPLETE",),
        ("A-B", "B-D"),
        ("DIRECT-LATER",),
    ]
    assert [option.stops for option in options] == [0, 0, 1, 0]
    assert [option.data_completeness for option in options] == [2, 0, 0, 0]
    assert all(option.possible_not_confirmed_bookable for option in options)
