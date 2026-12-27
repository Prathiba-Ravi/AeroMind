from typing import Any

import httpx

from app.schemas.live_flights import LiveFlightRead

RAPIDAPI_HOST = "aerodatabox.p.rapidapi.com"
RAPIDAPI_URL = f"https://{RAPIDAPI_HOST}/flights/number"


class AeroDataBoxError(Exception):
    """Base class for safe, user-facing AeroDataBox failures."""


class AeroDataBoxQuotaError(AeroDataBoxError):
    pass


class AeroDataBoxUnavailableError(AeroDataBoxError):
    pass


def _nested_text(value: Any, *keys: str) -> str | None:
    current = value
    for key in keys:
        if not isinstance(current, dict):
            return None
        current = current.get(key)
    return current if isinstance(current, str) and current.strip() else None


def _airport_code(airport: Any) -> str | None:
    if not isinstance(airport, dict):
        return None
    for key in ("iata", "icao"):
        value = airport.get(key)
        if isinstance(value, str) and value.strip():
            return value
    return None


def _text(value: Any) -> str | None:
    return value if isinstance(value, str) and value.strip() else None


def _time(flight: dict[str, Any], direction: str, kind: str) -> str | None:
    value = _nested_text(flight, direction, f"{kind}Time", "local")
    if value:
        return value
    return _nested_text(flight, direction, f"{kind}Time", "utc")


def normalize_live_flight(row: dict[str, Any]) -> LiveFlightRead:
    departure = row.get("departure")
    arrival = row.get("arrival")
    departure_airport = departure.get("airport") if isinstance(departure, dict) else None
    arrival_airport = arrival.get("airport") if isinstance(arrival, dict) else None
    airline = row.get("airline")
    airline_name = airline.get("name") if isinstance(airline, dict) else None

    return LiveFlightRead(
        flight_number=(row.get("number") if isinstance(row.get("number"), str) else None),
        airline=_text(airline_name),
        status=_text(row.get("status")),
        origin_code=_airport_code(departure_airport),
        origin_name=(
            _text(departure_airport.get("name"))
            if isinstance(departure_airport, dict)
            else None
        ),
        destination_code=_airport_code(arrival_airport),
        destination_name=(
            _text(arrival_airport.get("name")) if isinstance(arrival_airport, dict) else None
        ),
        scheduled_departure=_time(row, "departure", "scheduled"),
        estimated_departure=_time(row, "departure", "revised"),
        actual_departure=_time(row, "departure", "actual"),
        scheduled_arrival=_time(row, "arrival", "scheduled"),
        estimated_arrival=_time(row, "arrival", "revised"),
        actual_arrival=_time(row, "arrival", "actual"),
    )


class AeroDataBoxProvider:
    def __init__(self, api_key: str | None, timeout_seconds: int = 8) -> None:
        self._api_key = api_key.strip() if api_key else None
        self._timeout_seconds = timeout_seconds

    async def lookup(self, flight_number: str, date_local: str) -> list[LiveFlightRead]:
        if not self._api_key:
            raise AeroDataBoxUnavailableError(
                "Live lookup is not configured. Ask the administrator to add the API key."
            )

        url = f"{RAPIDAPI_URL}/{flight_number}/{date_local}"
        try:
            async with httpx.AsyncClient(timeout=self._timeout_seconds) as client:
                response = await client.get(
                    url,
                    headers={
                        "X-RapidAPI-Key": self._api_key,
                        "X-RapidAPI-Host": RAPIDAPI_HOST,
                    },
                )
        except httpx.TimeoutException as exc:
            raise AeroDataBoxUnavailableError(
                "AeroDataBox did not respond in time. Try again later."
            ) from exc
        except httpx.HTTPError as exc:
            raise AeroDataBoxUnavailableError(
                "AeroDataBox is temporarily unavailable. Try again later."
            ) from exc

        if response.status_code == 404:
            return []
        if response.status_code == 429:
            raise AeroDataBoxQuotaError(
                "AeroDataBox quota or rate limit has been reached. Try again later."
            )
        if response.status_code in {401, 403}:
            raise AeroDataBoxUnavailableError(
                "AeroDataBox rejected the configured API key or plan."
            )
        if response.is_error:
            raise AeroDataBoxUnavailableError(
                "AeroDataBox is temporarily unavailable. Try again later."
            )

        try:
            payload = response.json()
        except ValueError as exc:
            raise AeroDataBoxUnavailableError(
                "AeroDataBox returned an unreadable response."
            ) from exc
        if not isinstance(payload, list):
            raise AeroDataBoxUnavailableError("AeroDataBox returned an unexpected response.")
        return [normalize_live_flight(row) for row in payload if isinstance(row, dict)]


__all__ = [
    "AeroDataBoxError",
    "AeroDataBoxProvider",
    "AeroDataBoxQuotaError",
    "AeroDataBoxUnavailableError",
    "normalize_live_flight",
]
