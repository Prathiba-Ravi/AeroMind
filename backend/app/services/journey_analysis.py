from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.connections import ConnectionAssessment, ConnectionFlight, analyze_connection
from app.domain.rescue import (
    RescueFlight,
    RescueRequest,
    find_rescue_options,
)
from app.models import Flight, Journey
from app.models.enums import FlightStatus, RiskLevel
from app.providers.flights import FlightDataProvider
from app.repositories.journeys import JourneyRepository
from app.schemas.analysis import (
    ConnectionAnalysisRead,
    JourneyAnalysisRead,
    JourneyRescueConnectionRead,
    JourneyRescueOptionRead,
    JourneyRescueRead,
)
from app.schemas.flights import FlightSummaryRead

ANALYSIS_NOTICE = (
    "This analysis is informational; any rescue alternatives are possible and not "
    "confirmed bookable."
)


class JourneyAnalysisService:
    def __init__(self, session: AsyncSession, provider: FlightDataProvider) -> None:
        self._repository = JourneyRepository(session)
        self._provider = provider

    async def analyze(self, journey_id: UUID, user_id: UUID) -> JourneyAnalysisRead | None:
        journey = await self._repository.get_for_user(journey_id, user_id)
        if journey is None:
            return None
        connections = [
            _connection_read(inbound_sequence, inbound, outbound)
            for inbound_sequence, inbound, outbound in _journey_connections(journey)
        ]
        return JourneyAnalysisRead(
            journey_id=journey.id,
            connections=connections,
            notice=ANALYSIS_NOTICE,
        )

    async def find_rescue(
        self,
        journey_id: UUID,
        user_id: UUID,
    ) -> JourneyRescueRead | None:
        journey = await self._repository.get_for_user(journey_id, user_id)
        if journey is None:
            return None

        schedule = await self._provider.list_flights()
        rescue_flights = [_rescue_flight(flight) for flight in schedule]
        schedule_by_id = {flight.id: flight for flight in schedule}
        connections: list[JourneyRescueConnectionRead] = []
        for inbound_sequence, inbound, outbound in _journey_connections(journey):
            assessment = _assess_connection(inbound, outbound)
            options = []
            needs_rescue = assessment.risk_level in {
                RiskLevel.AT_RISK,
                RiskLevel.MISSED,
            } or outbound.status is FlightStatus.CANCELLED
            if needs_rescue:
                inbound_rescue_flight = _rescue_flight(FlightSummaryRead.from_flight(inbound))
                if inbound_rescue_flight.status is not FlightStatus.CANCELLED:
                    results = find_rescue_options(
                        rescue_flights,
                        RescueRequest(
                            origin_airport_code=inbound.destination_airport.iata_code,
                            destination_airport_code=outbound.destination_airport.iata_code,
                            available_at=inbound_rescue_flight.estimated_arrival_at
                            or inbound_rescue_flight.scheduled_arrival_at,
                            prior_flight=inbound_rescue_flight,
                        ),
                    )
                    options = [
                        JourneyRescueOptionRead(
                            flights=[
                                schedule_by_id[flight.id]
                                for flight in option.flights
                            ],
                            arrival_at=option.arrival_at,
                            stops=option.stops,
                            data_completeness=option.data_completeness,
                            possible_not_confirmed_bookable=(
                                option.possible_not_confirmed_bookable
                            ),
                        )
                        for option in results
                    ]
            connections.append(
                JourneyRescueConnectionRead(
                    inbound_sequence=inbound_sequence,
                    outbound_sequence=inbound_sequence + 1,
                    risk_level=assessment.risk_level,
                    options=options,
                )
            )
        return JourneyRescueRead(journey_id=journey.id, connections=connections)


def _journey_connections(
    journey: Journey,
) -> list[tuple[int, Flight, Flight]]:
    segments = sorted(journey.segments, key=lambda segment: segment.sequence_number)
    return [
        (inbound.sequence_number, inbound.flight, outbound.flight)
        for inbound, outbound in zip(segments, segments[1:], strict=False)
    ]


def _connection_read(
    inbound_sequence: int,
    inbound: Flight,
    outbound: Flight,
) -> ConnectionAnalysisRead:
    assessment = _assess_connection(inbound, outbound)
    return ConnectionAnalysisRead(
        inbound_sequence=inbound_sequence,
        outbound_sequence=inbound_sequence + 1,
        buffer_minutes=assessment.buffer_minutes,
        minimum_connection_minutes=assessment.minimum_connection_minutes,
        risk_level=assessment.risk_level,
        minimum_connection_is_assumption=assessment.minimum_connection_is_assumption,
    )


def _assess_connection(inbound: Flight, outbound: Flight) -> ConnectionAssessment:
    return analyze_connection(
        _connection_flight(inbound),
        _connection_flight(outbound),
    )


def _connection_flight(flight: Flight) -> ConnectionFlight:
    summary = FlightSummaryRead.from_flight(flight)
    return ConnectionFlight(
        origin_airport_code=summary.origin.iata_code,
        destination_airport_code=summary.destination.iata_code,
        origin_country_code=summary.origin.country_code,
        destination_country_code=summary.destination.country_code,
        scheduled_departure_at=summary.scheduled_departure_at,
        scheduled_arrival_at=summary.scheduled_arrival_at,
        estimated_departure_at=summary.estimated_departure_at,
        estimated_arrival_at=summary.estimated_arrival_at,
    )


def _rescue_flight(flight: FlightSummaryRead) -> RescueFlight:
    return RescueFlight(
        id=flight.id,
        flight_number=flight.flight_number,
        origin_airport_code=flight.origin.iata_code,
        destination_airport_code=flight.destination.iata_code,
        origin_country_code=flight.origin.country_code,
        destination_country_code=flight.destination.country_code,
        scheduled_departure_at=flight.scheduled_departure_at,
        scheduled_arrival_at=flight.scheduled_arrival_at,
        status=flight.status,
        data_source=flight.data_source,
        estimated_departure_at=flight.estimated_departure_at,
        estimated_arrival_at=flight.estimated_arrival_at,
    )


__all__ = ["JourneyAnalysisService"]
