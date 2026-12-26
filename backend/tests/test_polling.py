from datetime import date

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.models import Alert, DisruptionEvent, Flight, FlightSnapshot
from app.providers.flights import MockProvider
from app.services.polling import FlightPollService
from scripts.seed_mock_data import seed_mock_data


def test_poll_records_changed_snapshots_and_events_only_once(isolated_test_database) -> None:
    async def exercise(factory: async_sessionmaker[AsyncSession]) -> None:
        await seed_mock_data(factory, date(2027, 1, 1))
        async with factory() as session:
            provider = MockProvider(session)
            outbound = await session.scalar(
                select(Flight).where(Flight.flight_number == "SMP2-002")
            )
            assert outbound is not None
            assert await provider.simulate_disruption(outbound.id) is True
            await session.commit()

            poller = FlightPollService(session, provider)
            result = await poller.poll_once()
            assert result.flights_checked == 2
            assert result.snapshots_added == 1
            assert result.events_created == 3

            assert await session.scalar(
                select(func.count(FlightSnapshot.id)).where(
                    FlightSnapshot.flight_id == outbound.id
                )
            ) == 2
            assert await session.scalar(
                select(func.count(DisruptionEvent.id)).where(
                    DisruptionEvent.flight_id == outbound.id
                )
            ) == 3
            assert await session.scalar(select(func.count(Alert.id))) == 3

            repeated = await poller.poll_once()
            assert repeated.snapshots_added == 0
            assert repeated.events_created == 0
            assert await session.scalar(
                select(func.count(FlightSnapshot.id)).where(
                    FlightSnapshot.flight_id == outbound.id
                )
            ) == 2
            assert await session.scalar(
                select(func.count(DisruptionEvent.id)).where(
                    DisruptionEvent.flight_id == outbound.id
                )
            ) == 3

    isolated_test_database(exercise)
