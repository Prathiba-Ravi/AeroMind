from dataclasses import dataclass
from datetime import UTC, datetime

from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.detection import SnapshotState, detect_snapshot_changes
from app.domain.snapshots import snapshot_content_hash
from app.models import FlightSnapshot
from app.providers.flights import FlightDataProvider
from app.repositories.flights import FlightRepository, FlightSnapshotRepository
from app.services.disruptions import DisruptionEventService


@dataclass(frozen=True)
class PollResult:
    flights_checked: int
    snapshots_added: int
    events_created: int


class FlightPollService:
    def __init__(self, session: AsyncSession, provider: FlightDataProvider) -> None:
        self._session = session
        self._flights = FlightRepository(session)
        self._snapshots = FlightSnapshotRepository(session)
        self._provider = provider
        self._events = DisruptionEventService(session)

    async def poll_once(self) -> PollResult:
        flights = await self._flights.list_in_journeys()
        snapshots_added = 0
        events_created = 0
        for flight in flights:
            state = await self._provider.get_current_state(flight.id)
            if state is None:
                continue

            content_hash = snapshot_content_hash(
                state.status,
                state.estimated_departure_at,
                state.estimated_arrival_at,
                state.data_source,
            )
            previous_snapshot = await self._snapshots.latest_for_flight(flight.id)
            if previous_snapshot is not None and previous_snapshot.content_hash == content_hash:
                continue

            fetched_at = datetime.now(UTC)
            snapshot = FlightSnapshot(
                flight_id=flight.id,
                status=state.status,
                estimated_departure_at=state.estimated_departure_at,
                estimated_arrival_at=state.estimated_arrival_at,
                data_source=state.data_source,
                fetched_at=fetched_at,
                content_hash=content_hash,
            )
            await self._snapshots.append(snapshot)
            flight.status = state.status
            flight.data_source = state.data_source
            changes = detect_snapshot_changes(
                _snapshot_state(previous_snapshot),
                SnapshotState(
                    status=state.status,
                    estimated_departure_at=state.estimated_departure_at,
                    estimated_arrival_at=state.estimated_arrival_at,
                ),
                scheduled_departure_at=flight.scheduled_departure_at,
                scheduled_arrival_at=flight.scheduled_arrival_at,
            )
            if changes:
                events_created += await self._events.record_snapshot_change(
                    flight,
                    snapshot.id,
                    changes,
                    fetched_at,
                )
            snapshots_added += 1

        await self._session.commit()
        return PollResult(
            flights_checked=len(flights),
            snapshots_added=snapshots_added,
            events_created=events_created,
        )


def _snapshot_state(snapshot: FlightSnapshot | None) -> SnapshotState | None:
    if snapshot is None:
        return None
    return SnapshotState(
        status=snapshot.status,
        estimated_departure_at=snapshot.estimated_departure_at,
        estimated_arrival_at=snapshot.estimated_arrival_at,
    )


__all__ = ["FlightPollService", "PollResult"]
