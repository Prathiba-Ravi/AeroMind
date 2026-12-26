import hashlib
import json
from datetime import UTC, datetime

from app.models.enums import DataSource, FlightStatus


def snapshot_content_hash(
    status: FlightStatus,
    estimated_departure_at: datetime | None,
    estimated_arrival_at: datetime | None,
    data_source: DataSource,
) -> str:
    values = [
        status.value,
        _utc_isoformat(estimated_departure_at),
        _utc_isoformat(estimated_arrival_at),
        data_source.value,
    ]
    payload = json.dumps(values, separators=(",", ":"), ensure_ascii=True)
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


def _utc_isoformat(value: datetime | None) -> str | None:
    if value is None:
        return None
    if value.utcoffset() is None:
        raise ValueError("Snapshot timestamps must be timezone-aware")
    return value.astimezone(UTC).isoformat()


__all__ = ["snapshot_content_hash"]
