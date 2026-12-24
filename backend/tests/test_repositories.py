import asyncio
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime, timedelta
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
    DataSource,
    DisruptionEvent,
    Flight,
    FlightSnapshot,
    FlightStatus,
)
from app.repositories.disruptions import DisruptionEventRepository
from app.repositories.flights import FlightRepository, FlightSnapshotRepository
from scripts.seed_mock_data import (
    CANCELLED_FLIGHT_INDICES,
    DELAYED_FLIGHT_INDICES,
    build_flight_seeds,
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
            latitude=40,
            longitude=-73,
            is_sample=True,
        ),
        destination_airport=Airport(
            iata_code=f"B{suffix}",
            name="Test Destination Airport",
            city="Test City",
            country_code="US",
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
        seeds = build_flight_seeds()
        flight_numbers = [seed.flight_number for seed in seeds]
        disruption_keys = [
            f"mock:{seed.flight_number}:{seed.status.value}:{seed.departure_at.isoformat()}"
            for seed in seeds
            if seed.index in DELAYED_FLIGHT_INDICES | CANCELLED_FLIGHT_INDICES
        ]

        async def seeded_counts() -> tuple[int, int, int]:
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
                return int(flights or 0), int(snapshots or 0), int(disruptions or 0)

        await seed_mock_data(factory)
        first_counts = await seeded_counts()
        await seed_mock_data(factory)
        second_counts = await seeded_counts()

        assert first_counts == (200, 200, 11)
        assert second_counts == first_counts

    isolated_test_database(exercise)
