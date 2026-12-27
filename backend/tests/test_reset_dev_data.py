import asyncio
from datetime import UTC, date, datetime
from types import SimpleNamespace

import pytest
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.models import (
    Alert,
    DataSource,
    DisruptionEvent,
    Flight,
    FlightSnapshot,
    Journey,
    User,
)
from app.schemas.journeys import JourneyWrite
from app.services.journeys import JourneyService
from scripts.reset_dev_data import (
    _database_name,
    main,
    reset_dev_data,
)
from scripts.seed_mock_data import seed_mock_data


def test_reset_function_refuses_production_before_database_access(monkeypatch) -> None:
    monkeypatch.setattr(
        "scripts.reset_dev_data.get_settings",
        lambda: SimpleNamespace(
            environment="production",
            database_url="postgresql+asyncpg://localhost/aeromind_prod",
        ),
    )

    with pytest.raises(RuntimeError, match="ENVIRONMENT=production"):
        asyncio.run(reset_dev_data())


def test_reset_prints_database_name_and_requires_confirmation(monkeypatch, capsys) -> None:
    monkeypatch.setattr(
        "scripts.reset_dev_data.get_settings",
        lambda: SimpleNamespace(
            environment="development",
            database_url="postgresql+asyncpg://user:secret@localhost/aeromind_dev",
        ),
    )

    with pytest.raises(SystemExit, match="Reset cancelled"):
        asyncio.run(main(input_fn=lambda _prompt: "wrong-name"))

    assert "Target database: aeromind_dev" in capsys.readouterr().out
    assert _database_name("postgresql+asyncpg://user:secret@localhost/aeromind_dev") == (
        "aeromind_dev"
    )


def test_reset_removes_dev_changes_and_reseeds_idempotently(
    isolated_test_database,
    monkeypatch,
) -> None:
    monkeypatch.setattr(
        "scripts.reset_dev_data.get_settings",
        lambda: SimpleNamespace(
            environment="development",
            database_url="postgresql+asyncpg://localhost/aeromind_test",
        ),
    )

    async def exercise(factory: async_sessionmaker[AsyncSession]) -> None:
        await seed_mock_data(factory, date(2027, 1, 1))
        async with factory() as session:
            flight = await session.scalar(
                select(Flight).where(Flight.flight_number == "SMP2-006")
            )
            assert flight is not None
            owner = User(external_auth_id="reset-test-user")
            session.add(owner)
            await session.flush()
            journey = await JourneyService(session).create(
                owner.id,
                JourneyWrite(name="Temporary journey", segments=[flight.id]),
            )
            event = DisruptionEvent(
                flight_id=flight.id,
                dedupe_key="reset-test:event",
                event_type="status_change",
                summary="Temporary event",
                occurred_at=datetime.now(UTC),
                data_source=DataSource.MOCK,
            )
            session.add(event)
            await session.flush()
            session.add_all(
                [
                    Alert(
                        user_id=owner.id,
                        journey_id=journey.id,
                        disruption_event_id=event.id,
                        title="Temporary alert",
                        message="Temporary alert message",
                    ),
                    FlightSnapshot(
                        flight_id=flight.id,
                        status=flight.status,
                        data_source=DataSource.MOCK,
                        content_hash="reset-test-snapshot",
                    ),
                ]
            )
            await session.commit()

        counts = await reset_dev_data(factory, date(2027, 1, 1))
        assert counts["cleared"] == {
            "alerts": 1,
            "journeys": 2,
            "events": 13,
            "snapshots": 201,
        }
        assert counts["seeded"]["flights"] == 0
        assert counts["seeded"]["snapshots"] == 200

        second_reset = await reset_dev_data(factory, date(2027, 1, 1))
        assert second_reset["seeded"]["flights"] == 0
        assert second_reset["seeded"]["snapshots"] == 200
        async with factory() as session:
            assert await session.scalar(select(func.count(Journey.id))) == 1
            assert await session.scalar(select(func.count(Alert.id))) == 0
            assert await session.scalar(select(func.count(DisruptionEvent.id))) == 12
            assert await session.scalar(select(func.count(FlightSnapshot.id))) == 200

    isolated_test_database(exercise)
