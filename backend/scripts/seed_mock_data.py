import asyncio
import hashlib
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.db.session import get_session_factory
from app.models import (
    Airline,
    Airport,
    ConnectionAnalysis,
    DataSource,
    DisruptionEvent,
    Flight,
    FlightSnapshot,
    FlightStatus,
    Journey,
    JourneySegment,
    User,
)

SEED_START = datetime(2026, 12, 24, 0, 0, tzinfo=UTC)
FETCHED_AT = SEED_START
AIRPORTS = (
    ("JFK", "KJFK", "John F. Kennedy International Airport", "New York", "US", 40.6413, -73.7781),
    ("LAX", "KLAX", "Los Angeles International Airport", "Los Angeles", "US", 33.9416, -118.4085),
    ("ORD", "KORD", "O'Hare International Airport", "Chicago", "US", 41.9742, -87.9073),
    (
        "ATL",
        "KATL",
        "Hartsfield-Jackson Atlanta International Airport",
        "Atlanta",
        "US",
        33.6407,
        -84.4277,
    ),
    (
        "SFO",
        "KSFO",
        "San Francisco International Airport",
        "San Francisco",
        "US",
        37.6213,
        -122.3790,
    ),
    ("SEA", "KSEA", "Seattle-Tacoma International Airport", "Seattle", "US", 47.4502, -122.3088),
    ("BOS", "KBOS", "Logan International Airport", "Boston", "US", 42.3656, -71.0096),
    ("MIA", "KMIA", "Miami International Airport", "Miami", "US", 25.7959, -80.2870),
    ("DFW", "KDFW", "Dallas Fort Worth International Airport", "Dallas", "US", 32.8998, -97.0403),
    ("DEN", "KDEN", "Denver International Airport", "Denver", "US", 39.8561, -104.6737),
    (
        "IAD",
        "KIAD",
        "Washington Dulles International Airport",
        "Washington",
        "US",
        38.9531,
        -77.4565,
    ),
    ("LAS", "KLAS", "Harry Reid International Airport", "Las Vegas", "US", 36.0840, -115.1537),
    ("LHR", "EGLL", "Heathrow Airport", "London", "GB", 51.4700, -0.4543),
    ("CDG", "LFPG", "Charles de Gaulle Airport", "Paris", "FR", 49.0097, 2.5479),
    ("FRA", "EDDF", "Frankfurt Airport", "Frankfurt", "DE", 50.0379, 8.5622),
    ("AMS", "EHAM", "Amsterdam Airport Schiphol", "Amsterdam", "NL", 52.3105, 4.7683),
    ("MAD", "LEMD", "Adolfo Suárez Madrid-Barajas Airport", "Madrid", "ES", 40.4983, -3.5676),
    ("FCO", "LIRF", "Leonardo da Vinci–Fiumicino Airport", "Rome", "IT", 41.8003, 12.2389),
    ("ZRH", "LSZH", "Zurich Airport", "Zurich", "CH", 47.4581, 8.5555),
    ("IST", "LTFM", "Istanbul Airport", "Istanbul", "TR", 41.2753, 28.7519),
    ("HND", "RJTT", "Haneda Airport", "Tokyo", "JP", 35.5494, 139.7798),
    ("NRT", "RJAA", "Narita International Airport", "Narita", "JP", 35.7720, 140.3929),
    ("SIN", "WSSS", "Singapore Changi Airport", "Singapore", "SG", 1.3644, 103.9915),
    ("HKG", "VHHH", "Hong Kong International Airport", "Hong Kong", "HK", 22.3080, 113.9185),
    ("DEL", "VIDP", "Indira Gandhi International Airport", "Delhi", "IN", 28.5562, 77.1000),
    (
        "BOM",
        "VABB",
        "Chhatrapati Shivaji Maharaj International Airport",
        "Mumbai",
        "IN",
        19.0896,
        72.8656,
    ),
    ("DXB", "OMDB", "Dubai International Airport", "Dubai", "AE", 25.2532, 55.3657),
    ("DOH", "OTHH", "Hamad International Airport", "Doha", "QA", 25.2731, 51.6081),
    ("SYD", "YSSY", "Sydney Kingsford Smith Airport", "Sydney", "AU", -33.9399, 151.1753),
    ("MEL", "YMML", "Melbourne Airport", "Melbourne", "AU", -37.6690, 144.8410),
)
AIRLINES = (
    ("SMP1", "Nimbus Sample Air"),
    ("SMP2", "Meridian Sample Air"),
    ("SMP3", "Tandem Sample Air"),
    ("SMP4", "Orbit Sample Air"),
)
DELAYED_FLIGHT_INDICES = {4, 22, 63, 101, 144, 191}
CANCELLED_FLIGHT_INDICES = {7, 43, 88, 121, 176}


@dataclass(frozen=True)
class FlightSeed:
    index: int
    airline_code: str
    flight_number: str
    origin_code: str
    destination_code: str
    departure_at: datetime
    arrival_at: datetime
    status: FlightStatus


def build_flight_seeds() -> list[FlightSeed]:
    seeds = []
    airport_codes = [airport[0] for airport in AIRPORTS]
    for index in range(200):
        day_index, daily_index = divmod(index, 40)
        if index == 0:
            origin_index, destination_index = 0, 1
            departure_at = SEED_START + timedelta(hours=5)
            duration = timedelta(hours=2)
        elif index == 1:
            origin_index, destination_index = 1, 2
            departure_at = SEED_START + timedelta(hours=7, minutes=35)
            duration = timedelta(hours=2)
        else:
            origin_index = (index * 7 + day_index) % len(airport_codes)
            destination_index = (origin_index + 1 + index % 11) % len(airport_codes)
            departure_at = SEED_START + timedelta(
                days=day_index,
                hours=8 + daily_index // 3,
                minutes=(daily_index % 3) * 20,
            )
            duration = timedelta(hours=2, minutes=(index % 8) * 20)
        airline_code = AIRLINES[index % len(AIRLINES)][0]
        status = (
            FlightStatus.CANCELLED
            if index in CANCELLED_FLIGHT_INDICES
            else FlightStatus.DELAYED
            if index in DELAYED_FLIGHT_INDICES
            else FlightStatus.SCHEDULED
        )
        seeds.append(
            FlightSeed(
                index=index,
                airline_code=airline_code,
                flight_number=f"{airline_code}-{index + 1:03}",
                origin_code=airport_codes[origin_index],
                destination_code=airport_codes[destination_index],
                departure_at=departure_at,
                arrival_at=departure_at + duration,
                status=status,
            )
        )
    return seeds


async def _add_missing_airports(session: AsyncSession) -> tuple[dict[str, Airport], int]:
    rows = (await session.scalars(select(Airport))).all()
    existing = {airport.iata_code: airport for airport in rows}
    added = 0
    for iata, icao, name, city, country, latitude, longitude in AIRPORTS:
        if iata not in existing:
            airport = Airport(
                iata_code=iata,
                icao_code=icao,
                name=name,
                city=city,
                country_code=country,
                latitude=latitude,
                longitude=longitude,
                is_sample=True,
            )
            session.add(airport)
            existing[iata] = airport
            added += 1
    await session.flush()
    return existing, added


async def _add_missing_airlines(session: AsyncSession) -> tuple[dict[str, Airline], int]:
    rows = (await session.scalars(select(Airline))).all()
    existing = {airline.code: airline for airline in rows}
    added = 0
    for code, name in AIRLINES:
        if code not in existing:
            airline = Airline(code=code, name=name, is_fictional=True)
            session.add(airline)
            existing[code] = airline
            added += 1
    await session.flush()
    return existing, added


async def _add_missing_flights(
    session: AsyncSession,
    airport_by_code: dict[str, Airport],
    airline_by_code: dict[str, Airline],
    seeds: Sequence[FlightSeed],
) -> tuple[dict[str, Flight], int]:
    rows = (
        await session.scalars(
            select(Flight).where(
                Flight.data_source == DataSource.MOCK,
                Flight.flight_number.in_([seed.flight_number for seed in seeds]),
            )
        )
    ).all()
    existing = {flight.flight_number: flight for flight in rows}
    added = 0
    for seed in seeds:
        if seed.flight_number in existing:
            continue
        flight = Flight(
            airline=airline_by_code[seed.airline_code],
            flight_number=seed.flight_number,
            origin_airport=airport_by_code[seed.origin_code],
            destination_airport=airport_by_code[seed.destination_code],
            scheduled_departure_at=seed.departure_at,
            scheduled_arrival_at=seed.arrival_at,
            status=seed.status,
            data_source=DataSource.MOCK,
        )
        session.add(flight)
        existing[seed.flight_number] = flight
        added += 1
    await session.flush()
    return existing, added


def _snapshot_hash(seed: FlightSeed) -> str:
    payload = "|".join(
        (
            seed.flight_number,
            seed.status.value,
            seed.departure_at.isoformat(),
            seed.arrival_at.isoformat(),
        )
    )
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


async def _add_missing_snapshots(
    session: AsyncSession,
    flights_by_number: dict[str, Flight],
    seeds: Sequence[FlightSeed],
) -> int:
    hashes = {_snapshot_hash(seed) for seed in seeds}
    rows = (
        await session.scalars(select(FlightSnapshot).where(FlightSnapshot.content_hash.in_(hashes)))
    ).all()
    existing = {(row.flight_id, row.content_hash) for row in rows}
    added = 0
    for seed in seeds:
        flight = flights_by_number[seed.flight_number]
        content_hash = _snapshot_hash(seed)
        key = (flight.id, content_hash)
        if key in existing:
            continue
        delay = timedelta(minutes=45) if seed.status is FlightStatus.DELAYED else timedelta()
        session.add(
            FlightSnapshot(
                flight=flight,
                status=seed.status,
                estimated_departure_at=(
                    seed.departure_at + delay if seed.status is FlightStatus.DELAYED else None
                ),
                estimated_arrival_at=(
                    seed.arrival_at + delay if seed.status is FlightStatus.DELAYED else None
                ),
                data_source=DataSource.MOCK,
                fetched_at=FETCHED_AT,
                content_hash=content_hash,
            )
        )
        existing.add(key)
        added += 1
    await session.flush()
    return added


async def _add_missing_disruptions(
    session: AsyncSession,
    flights_by_number: dict[str, Flight],
    seeds: Sequence[FlightSeed],
) -> int:
    affected = [
        seed for seed in seeds if seed.status in {FlightStatus.DELAYED, FlightStatus.CANCELLED}
    ]
    dedupe_keys = [
        f"mock:{seed.flight_number}:{seed.status.value}:{seed.departure_at.isoformat()}"
        for seed in affected
    ]
    existing = set(
        (
            await session.scalars(
                select(DisruptionEvent.dedupe_key).where(
                    DisruptionEvent.dedupe_key.in_(dedupe_keys)
                )
            )
        ).all()
    )
    added = 0
    for seed, dedupe_key in zip(affected, dedupe_keys, strict=True):
        if dedupe_key in existing:
            continue
        session.add(
            DisruptionEvent(
                flight=flights_by_number[seed.flight_number],
                dedupe_key=dedupe_key,
                event_type=seed.status.value,
                summary=f"Sample scripted {seed.status.value} for {seed.flight_number}",
                occurred_at=seed.departure_at,
                data_source=DataSource.MOCK,
            )
        )
        existing.add(dedupe_key)
        added += 1
    await session.flush()
    return added


async def _ensure_tight_connection_scenario(
    session: AsyncSession,
    flights_by_number: dict[str, Flight],
    seeds: Sequence[FlightSeed],
) -> int:
    user = await session.scalar(select(User).where(User.external_auth_id == "mock-seed-user"))
    if user is None:
        user = User(external_auth_id="mock-seed-user")
        session.add(user)
        await session.flush()

    journey = await session.scalar(
        select(Journey).where(
            Journey.user_id == user.id,
            Journey.name == "Sample tight connection",
        )
    )
    if journey is None:
        journey = Journey(user=user, name="Sample tight connection")
        session.add(journey)
        await session.flush()

    selected_seeds = seeds[:2]
    existing_segments = (
        await session.scalars(select(JourneySegment).where(JourneySegment.journey_id == journey.id))
    ).all()
    by_sequence = {segment.sequence_number: segment for segment in existing_segments}
    for sequence_number, seed in enumerate(selected_seeds, start=1):
        if sequence_number not in by_sequence:
            segment = JourneySegment(
                journey=journey,
                flight=flights_by_number[seed.flight_number],
                sequence_number=sequence_number,
            )
            session.add(segment)
            by_sequence[sequence_number] = segment
    await session.flush()

    inbound = by_sequence[1]
    outbound = by_sequence[2]
    analysis = await session.scalar(
        select(ConnectionAnalysis).where(
            ConnectionAnalysis.journey_id == journey.id,
            ConnectionAnalysis.inbound_segment_id == inbound.id,
            ConnectionAnalysis.outbound_segment_id == outbound.id,
        )
    )
    if analysis is not None:
        return 0
    session.add(
        ConnectionAnalysis(
            journey=journey,
            inbound_segment=inbound,
            outbound_segment=outbound,
            minimum_minutes=45,
            available_minutes=35,
            risk_score=0.85,
            assessment="Sample tight connection: only 35 minutes are available.",
        )
    )
    await session.flush()
    return 1


async def seed_mock_data(
    session_factory: async_sessionmaker[AsyncSession] | None = None,
) -> dict[str, int]:
    factory = session_factory or get_session_factory()
    seeds = build_flight_seeds()
    async with factory() as session:
        airport_by_code, airports_added = await _add_missing_airports(session)
        airline_by_code, airlines_added = await _add_missing_airlines(session)
        flights_by_number, flights_added = await _add_missing_flights(
            session,
            airport_by_code,
            airline_by_code,
            seeds,
        )
        snapshots_added = await _add_missing_snapshots(session, flights_by_number, seeds)
        disruptions_added = await _add_missing_disruptions(session, flights_by_number, seeds)
        analyses_added = await _ensure_tight_connection_scenario(
            session,
            flights_by_number,
            seeds,
        )
        await session.commit()
    return {
        "airports": airports_added,
        "airlines": airlines_added,
        "flights": flights_added,
        "snapshots": snapshots_added,
        "disruptions": disruptions_added,
        "connection_analyses": analyses_added,
    }


async def main() -> None:
    counts = await seed_mock_data()
    for kind, count in counts.items():
        print(f"{kind}: {count} inserted")


if __name__ == "__main__":
    asyncio.run(main())
