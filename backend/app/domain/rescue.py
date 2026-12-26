from dataclasses import dataclass
from datetime import UTC, datetime
from heapq import heappop, heappush
from itertools import count
from uuid import UUID

from app.domain.connections import (
    DEFAULT_CONNECTION_THRESHOLDS,
    ConnectionFlight,
    ConnectionThresholds,
    analyze_connection,
)
from app.models.enums import DataSource, FlightStatus


@dataclass(frozen=True)
class RescueFlight:
    id: UUID
    flight_number: str
    origin_airport_code: str
    destination_airport_code: str
    origin_country_code: str
    destination_country_code: str
    scheduled_departure_at: datetime
    scheduled_arrival_at: datetime
    status: FlightStatus
    data_source: DataSource
    estimated_departure_at: datetime | None = None
    estimated_arrival_at: datetime | None = None


@dataclass(frozen=True)
class RescueRequest:
    origin_airport_code: str
    destination_airport_code: str
    available_at: datetime
    prior_flight: RescueFlight | None = None


@dataclass(frozen=True)
class RescueOption:
    flights: tuple[RescueFlight, ...]
    arrival_at: datetime
    stops: int
    data_completeness: int
    possible_not_confirmed_bookable: bool = True


def find_rescue_options(
    flights: list[RescueFlight],
    request: RescueRequest,
    thresholds: ConnectionThresholds = DEFAULT_CONNECTION_THRESHOLDS,
) -> list[RescueOption]:
    available_at = _as_utc(request.available_at)
    if request.origin_airport_code == request.destination_airport_code:
        return []
    if (
        request.prior_flight is not None
        and request.prior_flight.destination_airport_code != request.origin_airport_code
    ):
        raise ValueError("Prior flight must arrive at the rescue origin airport")
    if request.prior_flight is not None:
        _flight_times(request.prior_flight)
        if request.prior_flight.status is FlightStatus.CANCELLED:
            raise ValueError("A cancelled flight cannot be used as the prior connection")

    by_id: dict[UUID, RescueFlight] = {}
    departures_by_airport: dict[str, list[RescueFlight]] = {}
    for flight in flights:
        if flight.id in by_id:
            raise ValueError("Rescue schedule contains duplicate flight IDs")
        departure, arrival = _flight_times(flight)
        by_id[flight.id] = flight
        if flight.status is FlightStatus.CANCELLED:
            continue
        if flight.origin_airport_code == flight.destination_airport_code:
            raise ValueError("A rescue flight must use different origin and destination airports")
        if arrival <= departure:
            raise ValueError("A rescue flight must arrive after it departs")
        departures_by_airport.setdefault(flight.origin_airport_code, []).append(flight)

    for departures in departures_by_airport.values():
        departures.sort(
            key=lambda flight: (
                _flight_times(flight)[0],
                flight.flight_number,
                flight.id,
            )
        )

    best_paths: dict[UUID, tuple[RescueFlight, ...]] = {}
    queue: list[tuple[datetime, int, UUID, tuple[RescueFlight, ...]]] = []
    order = count()

    def add_path(flight: RescueFlight, path: tuple[RescueFlight, ...]) -> None:
        current = best_paths.get(flight.id)
        if current is not None and _path_rank(path) >= _path_rank(current):
            return
        best_paths[flight.id] = path
        arrival = _flight_times(flight)[1]
        heappush(queue, (arrival, next(order), flight.id, path))

    for flight in departures_by_airport.get(request.origin_airport_code, []):
        departure, _ = _flight_times(flight)
        if departure < available_at:
            continue
        if request.prior_flight is not None and not _can_connect(
            request.prior_flight,
            flight,
            thresholds,
        ):
            continue
        add_path(flight, (flight,))

    while queue:
        _, _, current_id, path = heappop(queue)
        if best_paths.get(current_id) != path:
            continue
        current = by_id[current_id]
        for next_flight in departures_by_airport.get(current.destination_airport_code, []):
            if not _can_connect(current, next_flight, thresholds):
                continue
            add_path(next_flight, path + (next_flight,))

    options = [
        RescueOption(
            flights=path,
            arrival_at=_flight_times(path[-1])[1],
            stops=len(path) - 1,
            data_completeness=sum(
                int(flight.estimated_departure_at is not None)
                + int(flight.estimated_arrival_at is not None)
                for flight in path
            ),
        )
        for flight_id, path in best_paths.items()
        if by_id[flight_id].destination_airport_code == request.destination_airport_code
    ]
    options.sort(
        key=lambda option: (
            option.arrival_at,
            option.stops,
            -option.data_completeness,
            tuple(flight.flight_number for flight in option.flights),
        )
    )
    return options


def _flight_times(flight: RescueFlight) -> tuple[datetime, datetime]:
    times = (
        flight.scheduled_departure_at,
        flight.scheduled_arrival_at,
        flight.estimated_departure_at,
        flight.estimated_arrival_at,
    )
    if any(value is not None and value.utcoffset() is None for value in times):
        raise ValueError("Rescue flight times must be timezone-aware")
    departure = _as_utc(flight.estimated_departure_at or flight.scheduled_departure_at)
    arrival = _as_utc(flight.estimated_arrival_at or flight.scheduled_arrival_at)
    if arrival <= departure:
        raise ValueError("A rescue flight must arrive after it departs")
    return departure, arrival


def _as_utc(value: datetime) -> datetime:
    if value.utcoffset() is None:
        raise ValueError("Rescue search times must be timezone-aware")
    return value.astimezone(UTC)


def _can_connect(
    inbound: RescueFlight,
    outbound: RescueFlight,
    thresholds: ConnectionThresholds,
) -> bool:
    assessment = analyze_connection(
        _connection_flight(inbound),
        _connection_flight(outbound),
        thresholds,
    )
    return assessment.buffer_minutes >= assessment.minimum_connection_minutes


def _connection_flight(flight: RescueFlight) -> ConnectionFlight:
    return ConnectionFlight(
        origin_airport_code=flight.origin_airport_code,
        destination_airport_code=flight.destination_airport_code,
        origin_country_code=flight.origin_country_code,
        destination_country_code=flight.destination_country_code,
        scheduled_departure_at=flight.scheduled_departure_at,
        scheduled_arrival_at=flight.scheduled_arrival_at,
        estimated_departure_at=flight.estimated_departure_at,
        estimated_arrival_at=flight.estimated_arrival_at,
    )


def _path_rank(path: tuple[RescueFlight, ...]) -> tuple[int, int, tuple[str, ...]]:
    completeness = sum(
        int(flight.estimated_departure_at is not None)
        + int(flight.estimated_arrival_at is not None)
        for flight in path
    )
    return len(path) - 1, -completeness, tuple(flight.flight_number for flight in path)


__all__ = [
    "RescueFlight",
    "RescueOption",
    "RescueRequest",
    "find_rescue_options",
]
