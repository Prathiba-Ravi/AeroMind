from datetime import UTC, datetime, timedelta

import pytest

from app.domain.detection import (
    DetectionThresholds,
    SnapshotState,
    detect_snapshot_changes,
)
from app.models.enums import FlightStatus

SCHEDULED_DEPARTURE = datetime(2027, 1, 1, 10, tzinfo=UTC)
SCHEDULED_ARRIVAL = datetime(2027, 1, 1, 12, tzinfo=UTC)


def _state(
    status: FlightStatus = FlightStatus.SCHEDULED,
    *,
    departure_delay: int | None = None,
    arrival_shift: int | None = None,
) -> SnapshotState:
    return SnapshotState(
        status=status,
        estimated_departure_at=(
            SCHEDULED_DEPARTURE + timedelta(minutes=departure_delay)
            if departure_delay is not None
            else None
        ),
        estimated_arrival_at=(
            SCHEDULED_ARRIVAL + timedelta(minutes=arrival_shift)
            if arrival_shift is not None
            else None
        ),
    )


def _detect(previous: SnapshotState, newest: SnapshotState):
    return detect_snapshot_changes(
        previous,
        newest,
        scheduled_departure_at=SCHEDULED_DEPARTURE,
        scheduled_arrival_at=SCHEDULED_ARRIVAL,
    )


def test_detection_reports_any_status_change() -> None:
    changes = _detect(
        _state(),
        _state(FlightStatus.BOARDING),
    )

    assert [(change.change_type, change.new_value) for change in changes] == [
        ("status_change", "boarding")
    ]


def test_detection_always_reports_cancellation() -> None:
    changes = _detect(
        _state(FlightStatus.DELAYED),
        _state(FlightStatus.CANCELLED),
    )

    assert changes[0].change_type == "cancellation"
    assert changes[0].new_value == "cancelled"


def test_detection_reports_departure_delay_change_at_exact_threshold() -> None:
    changes = _detect(
        _state(departure_delay=5),
        _state(departure_delay=20),
    )

    assert [(change.change_type, change.new_value) for change in changes] == [
        ("departure_delay_change", "+20")
    ]


def test_detection_ignores_three_minute_estimate_shift() -> None:
    changes = _detect(
        _state(departure_delay=5, arrival_shift=5),
        _state(departure_delay=8, arrival_shift=8),
    )

    assert changes == []


def test_detection_reports_arrival_shift_at_exact_threshold() -> None:
    changes = _detect(
        _state(arrival_shift=2),
        _state(arrival_shift=17),
    )

    assert [change.change_type for change in changes] == ["arrival_estimate_shift"]
    assert changes[0].new_value == "2027-01-01T12:17:00+00:00"


def test_detection_thresholds_are_configurable() -> None:
    changes = detect_snapshot_changes(
        _state(departure_delay=1),
        _state(departure_delay=6),
        scheduled_departure_at=SCHEDULED_DEPARTURE,
        scheduled_arrival_at=SCHEDULED_ARRIVAL,
        thresholds=DetectionThresholds(
            meaningful_delay_change_minutes=5,
            meaningful_arrival_shift_minutes=5,
        ),
    )

    assert changes[0].change_type == "departure_delay_change"


def test_detection_rejects_naive_snapshot_times() -> None:
    naive = SnapshotState(
        status=FlightStatus.SCHEDULED,
        estimated_departure_at=datetime(2027, 1, 1, 10),
        estimated_arrival_at=None,
    )

    with pytest.raises(ValueError, match="timezone-aware"):
        detect_snapshot_changes(
            naive,
            _state(),
            scheduled_departure_at=SCHEDULED_DEPARTURE,
            scheduled_arrival_at=SCHEDULED_ARRIVAL,
        )
