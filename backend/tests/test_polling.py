from datetime import date

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.config import get_settings
from app.models import Alert, DisruptionEvent, Flight, FlightSnapshot, User
from app.providers.flights import MockProvider
from app.schemas.journeys import JourneyWrite
from app.services.journeys import JourneyService
from app.services.polling import FlightPollService
from scripts.seed_mock_data import seed_mock_data


def test_poll_records_one_snapshot_event_and_alert_then_is_idempotent(
    isolated_test_database,
) -> None:
    async def exercise(factory: async_sessionmaker[AsyncSession]) -> None:
        assert get_settings().poll_interval_seconds == 0
        await seed_mock_data(factory, date(2027, 1, 1))
        async with factory() as session:
            provider = MockProvider(session)
            outbound = await session.scalar(
                select(Flight).where(Flight.flight_number == "SMP2-006")
            )
            assert outbound is not None
            owner = User(external_auth_id="polling-test-user")
            session.add(owner)
            await session.flush()
            await JourneyService(session).create(
                owner.id,
                JourneyWrite(name="Polling test journey", segments=[outbound.id]),
            )
            initial_snapshots = await session.scalar(
                select(func.count(FlightSnapshot.id)).where(
                    FlightSnapshot.flight_id == outbound.id
                )
            )
            assert initial_snapshots == 1
            assert await provider.simulate_disruption(outbound.id) is True
            await session.commit()

            poller = FlightPollService(session, provider)
            result = await poller.poll_once()
            assert result.flights_checked == 3
            assert result.snapshots_added == 1
            assert result.events_created == 1

            assert await session.scalar(
                select(func.count(FlightSnapshot.id)).where(
                    FlightSnapshot.flight_id == outbound.id
                )
            ) == initial_snapshots + 1
            event = await session.scalar(
                select(DisruptionEvent).where(DisruptionEvent.flight_id == outbound.id)
            )
            assert event is not None
            assert event.event_type == "snapshot_change"
            assert "status_change" in event.summary
            assert "departure_delay_change" in event.summary
            assert "arrival_estimate_shift" in event.summary
            assert await session.scalar(
                select(func.count(DisruptionEvent.id)).where(
                    DisruptionEvent.flight_id == outbound.id
                )
            ) == 1
            assert await session.scalar(
                select(func.count(Alert.id)).where(
                    Alert.disruption_event_id == event.id,
                    Alert.user_id == owner.id,
                )
            ) == 1

            repeated = await poller.poll_once()
            assert repeated.snapshots_added == 0
            assert repeated.events_created == 0
            assert await session.scalar(
                select(func.count(FlightSnapshot.id)).where(
                    FlightSnapshot.flight_id == outbound.id
                )
            ) == initial_snapshots + 1
            assert await session.scalar(
                select(func.count(DisruptionEvent.id)).where(
                    DisruptionEvent.flight_id == outbound.id
                )
            ) == 1
            assert await session.scalar(
                select(func.count(Alert.id)).where(
                    Alert.disruption_event_id == event.id,
                    Alert.user_id == owner.id,
                )
            ) == 1

    isolated_test_database(exercise)
