from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Alert
from app.providers.flights import FlightDataProvider
from app.repositories.journeys import JourneyRepository
from app.schemas.analysis import ConnectionAnalysisRead
from app.schemas.assistant import FactItem, FactsBundle
from app.schemas.flights import FlightSummaryRead
from app.services.journey_analysis import JourneyAnalysisService


class FactsDataUnavailableError(RuntimeError):
    pass


class FactsBundleService:
    def __init__(self, session: AsyncSession, provider: FlightDataProvider) -> None:
        self._session = session
        self._repository = JourneyRepository(session)
        self._provider = provider
        self._analysis = JourneyAnalysisService(session, provider)

    async def build(self, journey_id: UUID, user_id: UUID) -> FactsBundle | None:
        journey = await self._repository.get_for_user(journey_id, user_id)
        if journey is None:
            return None

        facts: list[FactItem] = []
        for segment in sorted(journey.segments, key=lambda row: row.sequence_number):
            flight = await self._provider.get_flight(segment.flight_id)
            if flight is None:
                raise FactsDataUnavailableError("Flight data unavailable for a journey segment")
            facts.append(_flight_fact(flight))
        analysis = await self._analysis.analyze(journey_id, user_id)
        if analysis is not None:
            facts.extend(_connection_fact(connection) for connection in analysis.connections)

        alerts = await self._session.scalars(
            select(Alert)
            .where(Alert.user_id == user_id, Alert.journey_id == journey_id)
            .order_by(Alert.created_at.desc(), Alert.id)
        )
        facts.extend(
            FactItem(
                reference_id=f"alert:{alert.id}",
                kind="alert",
                source_id=alert.id,
                summary=alert.title,
                data={
                    "message": alert.message,
                    "created_at": alert.created_at.isoformat(),
                    "read": alert.read_at is not None,
                },
            )
            for alert in alerts
        )
        return FactsBundle(journey_id=journey.id, facts=facts)


def _flight_fact(summary: FlightSummaryRead) -> FactItem:
    return FactItem(
        reference_id=f"flight:{summary.id}",
        kind="flight",
        source_id=summary.id,
        summary=(
            f"{summary.flight_number} {summary.origin.iata_code} to "
            f"{summary.destination.iata_code}, status {summary.status.value}"
        ),
        data={
            "flight_number": summary.flight_number,
            "origin": summary.origin.iata_code,
            "destination": summary.destination.iata_code,
            "status": summary.status.value,
            "data_source": summary.data_source.value,
            "scheduled_departure_at": summary.scheduled_departure_at.isoformat(),
            "scheduled_arrival_at": summary.scheduled_arrival_at.isoformat(),
            "estimated_departure_at": (
                summary.estimated_departure_at.isoformat()
                if summary.estimated_departure_at
                else None
            ),
            "estimated_arrival_at": (
                summary.estimated_arrival_at.isoformat()
                if summary.estimated_arrival_at
                else None
            ),
            "fetched_at": summary.fetched_at.isoformat() if summary.fetched_at else None,
        },
    )


def _connection_fact(connection: ConnectionAnalysisRead) -> FactItem:
    return FactItem(
        reference_id=(
            f"connection:{connection.inbound_sequence}-{connection.outbound_sequence}"
        ),
        kind="connection",
        source_id=None,
        summary=(
            f"Connection {connection.inbound_sequence} to {connection.outbound_sequence} "
            f"has {connection.buffer_minutes:g} minutes of buffer and "
            f"{connection.risk_level.value} risk"
        ),
        data=connection.model_dump(mode="json"),
    )


__all__ = ["FactsBundleService"]
