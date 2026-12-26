import asyncio
from collections.abc import Awaitable, Callable
from datetime import UTC, date, datetime, timedelta
from uuid import uuid4

import pytest
from sqlalchemy import func, select
from sqlalchemy.engine import make_url
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.config import get_settings
from app.db.base import Base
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
)
from app.providers.flights import MockProvider
from app.repositories.disruptions import DisruptionEventRepository
from app.repositories.flights import FlightRepository, FlightSnapshotRepository
from scripts.seed_mock_data import (
    AIRPORT_TIMEZONES,
    AIRPORTS,
    CANCELLED_FLIGHT_INDICES,
    DELAYED_FLIGHT_INDICES,
    build_flight_seeds,
    flight_duration,
    seed_mock_data,
)


@pytest.fixture
def isolated_test_database() -> Callable[
    [Callable[[async_sessionmaker[AsyncSession]], Awaitable[None]]],
    None,
]:
    url = get_settings().test_database_url
    if not url:
        pytest.skip("Set TEST_DATABASE_URL to use the aeromind_test database")
    if make_url(url).database != "aeromind_test":
        raise RuntimeError("TEST_DATABASE_URL must point to the aeromind_test database")

    def run(operation: Callable[[async_sessionmaker[AsyncSession]], Awaitable[None]]) -> None:
        async def isolated_run() -> None:
            engine = create_async_engine(url, pool_pre_ping=True)
            try:
                async with engine.begin() as connection:
                    await connection.run_sync(Base.metadata.create_all)
                async with engine.connect() as connection:
                    outer_transaction = await connection.begin()
                    session_factory = async_sessionmaker(
                        bind=connection,
                        expire_on_commit=False,
                        join_transaction_mode="create_savepoint",
                    )
                    try:
                        await operation(session_factory)
                    finally:
                        await outer_transaction.rollback()
            finally:
                await engine.dispose()

        asyncio.run(isolated_run())

    return run


def _new_flight() -> Flight:
    suffix = uuid4().hex[:2].upper()
    now = datetime.now(UTC).replace(microsecond=0)
    return Flight(
        airline=Airline(code=f"T{suffix}", name="Repository Test Airline", is_fictional=True),
        flight_number=f"TEST-{suffix}",
        origin_airport=Airport(
            iata_code=f"A{suffix}",
            name="Test Origin Airport",
            city="Test City",
            country_code="US",
            timezone="America/New_York",
            latitude=40,
            longitude=-73,
            is_sample=True,
        ),
        destination_airport=Airport(
            iata_code=f"B{suffix}",
            name="Test Destination Airport",
            city="Test City",
            country_code="US",
            timezone="America/Chicago",
            latitude=41,
            longitude=-72,
            is_sample=True,
        ),
        scheduled_departure_at=now,
        scheduled_arrival_at=now + timedelta(hours=2),
        status=FlightStatus.SCHEDULED,
        data_source=DataSource.MOCK,
    )


def test_flight_repository_creates_and_reads_flight(isolated_test_database) -> None:
    async def exercise(factory: async_sessionmaker[AsyncSession]) -> None:
        async with factory() as session:
            repository = FlightRepository(session)
            created = await repository.create(_new_flight())
            loaded = await repository.get(created.id)
            assert loaded is not None
            assert loaded.flight_number == created.flight_number
            assert loaded.data_source is DataSource.MOCK

    isolated_test_database(exercise)


def test_flight_snapshots_are_append_only(isolated_test_database) -> None:
    async def exercise(factory: async_sessionmaker[AsyncSession]) -> None:
        async with factory() as session:
            flight = await FlightRepository(session).create(_new_flight())
            repository = FlightSnapshotRepository(session)
            snapshot = await repository.append(
                FlightSnapshot(
                    flight=flight,
                    status=FlightStatus.SCHEDULED,
                    data_source=DataSource.MOCK,
                    content_hash="a" * 64,
                )
            )
            await session.commit()
            flight_id = flight.id
            snapshot_id = snapshot.id
            snapshot.status = FlightStatus.DELAYED
            with pytest.raises(ValueError, match="append-only"):
                await session.flush()
            await session.rollback()

            persisted = await session.get(FlightSnapshot, snapshot_id)
            assert persisted is not None
            assert persisted.status is FlightStatus.SCHEDULED
            await repository.append(
                FlightSnapshot(
                    flight_id=flight_id,
                    status=FlightStatus.DELAYED,
                    data_source=DataSource.MOCK,
                    content_hash="b" * 64,
                )
            )
            snapshots = await repository.list_for_flight(flight_id)
            assert len(snapshots) == 2

    isolated_test_database(exercise)


def test_disruption_dedupe_key_rejects_duplicate(isolated_test_database) -> None:
    async def exercise(factory: async_sessionmaker[AsyncSession]) -> None:
        async with factory() as session:
            repository = DisruptionEventRepository(session)
            happened_at = datetime.now(UTC)
            for duplicate in (False, True):
                event = DisruptionEvent(
                    dedupe_key="test-duplicate-dedupe-key",
                    event_type="delay",
                    summary="Repository duplicate check",
                    occurred_at=happened_at,
                    data_source=DataSource.MOCK,
                )
                if not duplicate:
                    await repository.create(event)
                else:
                    with pytest.raises(IntegrityError):
                        await repository.create(event)

    isolated_test_database(exercise)


def test_mock_seed_is_idempotent(isolated_test_database) -> None:
    async def exercise(factory: async_sessionmaker[AsyncSession]) -> None:
        start_date = date(2027, 1, 1)
        seeds = build_flight_seeds(start_date)
        flight_numbers = [seed.flight_number for seed in seeds]
        disruption_keys = [
            f"mock:{seed.flight_number}:{seed.status.value}:{seed.departure_at.isoformat()}"
            for seed in seeds
            if seed.index in DELAYED_FLIGHT_INDICES | CANCELLED_FLIGHT_INDICES
        ]

        async def seeded_counts() -> tuple[int, int, int, int, int]:
            async with factory() as session:
                flights = await session.scalar(
                    select(func.count(Flight.id)).where(
                        Flight.flight_number.in_(flight_numbers),
                        Flight.data_source == DataSource.MOCK,
                    )
                )
                snapshots = await session.scalar(
                    select(func.count(FlightSnapshot.id))
                    .join(Flight)
                    .where(Flight.flight_number.in_(flight_numbers))
                )
                disruptions = await session.scalar(
                    select(func.count(DisruptionEvent.id)).where(
                        DisruptionEvent.dedupe_key.in_(disruption_keys)
                    )
                )
                airports = await session.scalar(
                    select(func.count(Airport.id)).where(
                        Airport.iata_code.in_([airport[0] for airport in AIRPORTS]),
                        Airport.is_sample.is_(True),
                        Airport.timezone.is_not(None),
                    )
                )
                analyses = await session.scalar(
                    select(func.count(ConnectionAnalysis.id))
                    .join(Journey)
                    .where(Journey.name == "Sample JFK-LAX-ORD tight connection")
                )
                return (
                    int(flights or 0),
                    int(snapshots or 0),
                    int(disruptions or 0),
                    int(airports or 0),
                    int(analyses or 0),
                )

        await seed_mock_data(factory, start_date)
        first_counts = await seeded_counts()
        async with factory() as session:
            journey = await session.scalar(
                select(Journey).where(Journey.name == "Sample JFK-LAX-ORD tight connection")
            )
            assert journey is not None
            segments = (
                await session.scalars(
                    select(JourneySegment)
                    .where(JourneySegment.journey_id == journey.id)
                    .order_by(JourneySegment.sequence_number)
                )
            ).all()
            assert len(segments) == 2
            first = await session.get(Flight, segments[0].flight_id)
            second = await session.get(Flight, segments[1].flight_id)
            assert first is not None and second is not None
            assert first.status is FlightStatus.DELAYED
            first_snapshot = await session.scalar(
                select(FlightSnapshot)
                .where(FlightSnapshot.flight_id == first.id)
                .where(FlightSnapshot.status == FlightStatus.DELAYED)
                .order_by(FlightSnapshot.fetched_at.desc())
            )
            assert first_snapshot is not None
            assert (
                first_snapshot.estimated_departure_at
                == first.scheduled_departure_at + timedelta(minutes=45)
            )
            assert (
                first_snapshot.estimated_arrival_at
                == first.scheduled_arrival_at + timedelta(minutes=45)
            )
            assert second.scheduled_departure_at - first.scheduled_arrival_at == timedelta(
                minutes=35
            )
            lax = await session.scalar(select(Airport).where(Airport.iata_code == "LAX"))
            ord_airport = await session.scalar(select(Airport).where(Airport.iata_code == "ORD"))
            assert lax is not None and ord_airport is not None
            alternates = await session.scalar(
                select(func.count(Flight.id)).where(
                    Flight.origin_airport_id == lax.id,
                    Flight.destination_airport_id == ord_airport.id,
                    Flight.scheduled_departure_at > second.scheduled_departure_at,
                    Flight.scheduled_departure_at
                    <= second.scheduled_departure_at + timedelta(hours=24),
                )
            )
            assert int(alternates or 0) >= 2

        await seed_mock_data(factory, start_date)
        second_counts = await seeded_counts()

        assert first_counts[0] == 200
        assert first_counts[1] >= 200
        assert first_counts[2:] == (12, 30, 0)
        assert second_counts == first_counts

    isolated_test_database(exercise)


def test_sample_flights_follow_route_distance_and_connection_schedule() -> None:
    seeds = build_flight_seeds(date(2027, 1, 1))
    for seed in seeds:
        assert seed.arrival_at - seed.departure_at == flight_duration(
            seed.origin_code,
            seed.destination_code,
        )

    inbound, outbound = seeds[:2]
    assert (inbound.origin_code, inbound.destination_code) == ("JFK", "LAX")
    assert (outbound.origin_code, outbound.destination_code) == ("LAX", "ORD")
    assert inbound.status.value == "delayed"
    assert outbound.departure_at - inbound.arrival_at == timedelta(minutes=35)

    alternates = [
        seed
        for seed in seeds[2:]
        if seed.origin_code == "LAX"
        and seed.destination_code == "ORD"
        and outbound.departure_at < seed.departure_at <= outbound.departure_at + timedelta(hours=24)
    ]
    assert len(alternates) >= 2
    assert len({airport[0] for airport in AIRPORTS}) == 30
    assert set(AIRPORT_TIMEZONES) == {airport[0] for airport in AIRPORTS}


def test_default_sample_flight_date_is_tomorrow_utc() -> None:
    expected_date = datetime.now(UTC).date() + timedelta(days=1)
    first = build_flight_seeds()[0]

    assert first.departure_at.date() == expected_date
    assert first.departure_at.tzinfo is UTC


def test_mock_provider_reads_seeded_flight_and_snapshot_history(isolated_test_database) -> None:
    async def exercise(factory: async_sessionmaker[AsyncSession]) -> None:
        await seed_mock_data(factory, date(2027, 1, 1))
        async with factory() as session:
            provider = MockProvider(session)
            flights = await provider.list_flights(
                origin="jfk",
                destination="lax",
                flight_date=date(2027, 1, 1),
            )
            assert len(flights) == 1
            assert flights[0].flight_number == "SMP1-001"
            assert flights[0].data_source is DataSource.MOCK
            assert flights[0].fetched_at is not None

            detail = await provider.get_flight(flights[0].id)
            assert detail is not None
            assert len(detail.snapshots) == 1
            assert detail.snapshots[0].data_source is DataSource.MOCK
            assert await provider.list_flights(origin="JFK", destination="BOS") == []

    isolated_test_database(exercise)
