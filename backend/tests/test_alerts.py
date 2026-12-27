from datetime import UTC, date, datetime
from uuid import uuid4

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.domain.detection import DetectedChange
from app.models import Alert, DisruptionEvent, Flight, Journey, User
from app.schemas.journeys import JourneyWrite
from app.services.alerts import AlertService
from app.services.disruptions import DisruptionEventService
from app.services.journeys import JourneyService
from scripts.seed_mock_data import seed_mock_data


def test_disruption_events_are_deduplicated_and_create_owner_alerts(
    isolated_test_database,
    monkeypatch,
) -> None:
    async def exercise(factory: async_sessionmaker[AsyncSession]) -> None:
        published: list[tuple[object, dict[str, object]]] = []

        async def capture_publish(user_id, message):
            published.append((user_id, message))

        monkeypatch.setattr("app.services.disruptions.alert_connections.publish", capture_publish)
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
            second_journey = await JourneyService(session).create(
                journey.user_id,
                JourneyWrite(name="Second affected journey", segments=[flight.id]),
            )
            changes = [
                DetectedChange(
                    change_type="status_change",
                    previous_value="scheduled",
                    new_value="delayed",
                    summary="Flight status changed from scheduled to delayed",
                ),
                DetectedChange(
                    change_type="departure_delay_change",
                    previous_value="+0",
                    new_value="+30",
                    summary="Estimated departure delay changed by +30 minutes",
                ),
                DetectedChange(
                    change_type="arrival_estimate_shift",
                    previous_value="2027-01-01T12:00:00+00:00",
                    new_value="2027-01-01T12:30:00+00:00",
                    summary="Estimated arrival shifted by +30 minutes",
                ),
            ]
            snapshot_id = uuid4()
            service = DisruptionEventService(session)
            occurred_at = datetime(2027, 1, 1, 10, tzinfo=UTC)

            assert (
                await service.record_snapshot_change(
                    flight,
                    snapshot_id,
                    changes,
                    occurred_at,
                )
                == 1
            )
            assert (
                await service.record_snapshot_change(
                    flight,
                    snapshot_id,
                    changes,
                    occurred_at,
                )
                == 0
            )
            assert len(published) == 1
            assert published[0][0] == journey.user_id
            assert published[0][1]["type"] == "alert.created"

            event = await session.scalar(
                select(DisruptionEvent).where(
                    DisruptionEvent.dedupe_key == f"{flight.id}:{snapshot_id}"
                )
            )
            assert event is not None
            assert event.event_type == "snapshot_change"
            assert "arrival_estimate_shift" in event.summary
            assert "departure_delay_change" in event.summary
            assert "status_change" in event.summary
            assert await session.scalar(
                select(func.count(Alert.id)).where(
                    Alert.disruption_event_id == event.id,
                    Alert.user_id == journey.user_id,
                )
            ) == 1

            alert_service = AlertService(session)
            alerts = await alert_service.list_for_user(journey.user_id)
            assert len(alerts) == 1
            assert alerts[0].journey_id in {journey.id, second_journey.id}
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
