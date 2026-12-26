from datetime import UTC, date, datetime

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.domain.detection import DetectedChange
from app.models import Alert, DisruptionEvent, Flight, Journey, User
from app.services.alerts import AlertService
from app.services.disruptions import DisruptionEventService
from scripts.seed_mock_data import seed_mock_data


def test_disruption_events_are_deduplicated_and_create_owner_alerts(
    isolated_test_database,
) -> None:
    async def exercise(factory: async_sessionmaker[AsyncSession]) -> None:
        await seed_mock_data(factory, date(2027, 1, 1))
        async with factory() as session:
            flight = await session.scalar(
                select(Flight).where(Flight.flight_number == "SMP1-001")
            )
            journey = await session.scalar(
                select(Journey).where(
                    Journey.name == "Sample JFK-LAX-ORD tight connection"
                )
            )
            assert flight is not None and journey is not None
            change = DetectedChange(
                change_type="status_change",
                previous_value="scheduled",
                new_value="boarding",
                summary="Flight status changed from scheduled to boarding",
            )
            service = DisruptionEventService(session)
            occurred_at = datetime(2027, 1, 1, 10, tzinfo=UTC)

            assert await service.record_changes(flight, [change], occurred_at) == 1
            assert await service.record_changes(flight, [change], occurred_at) == 0

            event = await session.scalar(
                select(DisruptionEvent).where(
                    DisruptionEvent.dedupe_key
                    == f"{flight.id}:{change.change_type}:{change.new_value}"
                )
            )
            assert event is not None
            assert await session.scalar(
                select(func.count(Alert.id)).where(
                    Alert.disruption_event_id == event.id,
                    Alert.journey_id == journey.id,
                )
            ) == 1

            alert_service = AlertService(session)
            alerts = await alert_service.list_for_user(journey.user_id)
            assert len(alerts) == 1
            read = await alert_service.mark_read(alerts[0].id, journey.user_id)
            assert read is not None and read.read_at is not None
            first_read_at = read.read_at
            repeated_read = await alert_service.mark_read(alerts[0].id, journey.user_id)
            assert repeated_read is not None
            assert repeated_read.read_at == first_read_at

            another_user = User(external_auth_id="alerts-other-user")
            session.add(another_user)
            await session.flush()
            assert await alert_service.mark_read(alerts[0].id, another_user.id) is None

    isolated_test_database(exercise)
