from dataclasses import dataclass
from datetime import UTC, datetime

from app.models.enums import FlightStatus


@dataclass(frozen=True)
class SnapshotState:
    status: FlightStatus
    estimated_departure_at: datetime | None
    estimated_arrival_at: datetime | None


@dataclass(frozen=True)
class DetectedChange:
    change_type: str
    previous_value: str
    new_value: str
    summary: str


@dataclass(frozen=True)
class DetectionThresholds:
    meaningful_delay_change_minutes: int = 15
    meaningful_arrival_shift_minutes: int = 15

    def __post_init__(self) -> None:
        if self.meaningful_delay_change_minutes <= 0:
            raise ValueError("The meaningful delay-change threshold must be positive")
        if self.meaningful_arrival_shift_minutes <= 0:
            raise ValueError("The meaningful arrival-shift threshold must be positive")


DEFAULT_DETECTION_THRESHOLDS = DetectionThresholds()


def detect_snapshot_changes(
    previous: SnapshotState | None,
    newest: SnapshotState,
    *,
    scheduled_departure_at: datetime,
    scheduled_arrival_at: datetime,
    thresholds: DetectionThresholds = DEFAULT_DETECTION_THRESHOLDS,
) -> list[DetectedChange]:
    _require_aware(
        (
            scheduled_departure_at,
            scheduled_arrival_at,
            previous.estimated_departure_at if previous else None,
            previous.estimated_arrival_at if previous else None,
            newest.estimated_departure_at,
            newest.estimated_arrival_at,
        )
    )
    if previous is None:
        return []

    changes: list[DetectedChange] = []
    if previous.status is not newest.status:
        is_cancellation = newest.status is FlightStatus.CANCELLED
        change_type = "cancellation" if is_cancellation else "status_change"
        changes.append(
            DetectedChange(
                change_type=change_type,
                previous_value=previous.status.value,
                new_value=newest.status.value,
                summary=(
                    "Flight was cancelled"
                    if is_cancellation
                    else f"Flight status changed from {previous.status.value} to "
                    f"{newest.status.value}"
                ),
            )
        )

    previous_departure_delay = _delay_minutes(
        previous.estimated_departure_at or scheduled_departure_at,
        scheduled_departure_at,
    )
    newest_departure_delay = _delay_minutes(
        newest.estimated_departure_at or scheduled_departure_at,
        scheduled_departure_at,
    )
    departure_delay_change = newest_departure_delay - previous_departure_delay
    if abs(departure_delay_change) >= thresholds.meaningful_delay_change_minutes:
        changes.append(
            DetectedChange(
                change_type="departure_delay_change",
                previous_value=_format_minutes(previous_departure_delay),
                new_value=_format_minutes(newest_departure_delay),
                summary=(
                    "Estimated departure delay changed by "
                    f"{_format_minutes(departure_delay_change)} minutes"
                ),
            )
        )

    previous_arrival = previous.estimated_arrival_at or scheduled_arrival_at
    newest_arrival = newest.estimated_arrival_at or scheduled_arrival_at
    arrival_shift = _minutes_between(newest_arrival, previous_arrival)
    if abs(arrival_shift) >= thresholds.meaningful_arrival_shift_minutes:
        changes.append(
            DetectedChange(
                change_type="arrival_estimate_shift",
                previous_value=_as_utc(previous_arrival).isoformat(),
                new_value=_as_utc(newest_arrival).isoformat(),
                summary=(
                    "Estimated arrival shifted by "
                    f"{_format_minutes(arrival_shift)} minutes"
                ),
            )
        )
    return changes


def _require_aware(values: tuple[datetime | None, ...]) -> None:
    if any(value is not None and value.utcoffset() is None for value in values):
        raise ValueError("Snapshot and scheduled times must be timezone-aware")


def _delay_minutes(estimate: datetime, scheduled: datetime) -> float:
    return _minutes_between(estimate, scheduled)


def _minutes_between(later: datetime, earlier: datetime) -> float:
    return (
        _as_utc(later) - _as_utc(earlier)
    ).total_seconds() / 60


def _as_utc(value: datetime) -> datetime:
    return value.astimezone(UTC)


def _format_minutes(value: float) -> str:
    return f"{value:+g}"


__all__ = [
    "DEFAULT_DETECTION_THRESHOLDS",
    "DetectedChange",
    "DetectionThresholds",
    "SnapshotState",
    "detect_snapshot_changes",
]
