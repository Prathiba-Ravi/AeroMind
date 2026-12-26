from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Flight, Journey, JourneySegment
from app.repositories.journeys import JourneyRepository
from app.schemas.flights import FlightSummaryRead
from app.schemas.journeys import JourneyRead, JourneySegmentRead, JourneyWrite


class JourneyValidationError(ValueError):
    pass


class JourneyService:
    def __init__(self, session: AsyncSession) -> None:
        self._repository = JourneyRepository(session)

    async def list_for_user(self, user_id: UUID) -> list[JourneyRead]:
        journeys = await self._repository.list_for_user(user_id)
        return [self._to_read(journey) for journey in journeys]

    async def get_for_user(self, journey_id: UUID, user_id: UUID) -> JourneyRead | None:
        journey = await self._repository.get_for_user(journey_id, user_id)
        return self._to_read(journey) if journey is not None else None

    async def create(self, user_id: UUID, request: JourneyWrite) -> JourneyRead:
        segments = await self._build_segments(request.segments)
        journey = Journey(user_id=user_id, name=request.name, segments=segments)
        await self._repository.add(journey)
        await self._repository.commit()
        return self._to_read(journey)

    async def update(
        self,
        journey_id: UUID,
        user_id: UUID,
        request: JourneyWrite,
    ) -> JourneyRead | None:
        journey = await self._repository.get_for_user(journey_id, user_id)
        if journey is None:
            return None

        flights = await self._ordered_flights(request.segments)
        journey.name = request.name
        segments_by_sequence = {segment.sequence_number: segment for segment in journey.segments}
        updated_segments = []
        for sequence_number, flight in enumerate(flights, start=1):
            segment = segments_by_sequence.pop(sequence_number, None)
            if segment is None:
                segment = JourneySegment(sequence_number=sequence_number, flight=flight)
            else:
                segment.flight = flight
            updated_segments.append(segment)
        for removed_segment in segments_by_sequence.values():
            journey.segments.remove(removed_segment)
        journey.segments = updated_segments
        await self._repository.commit()
        return self._to_read(journey)

    async def delete(self, journey_id: UUID, user_id: UUID) -> bool:
        journey = await self._repository.get_for_user(journey_id, user_id)
        if journey is None:
            return False
        await self._repository.delete(journey)
        await self._repository.commit()
        return True

    async def _build_segments(self, flight_ids: list[UUID]) -> list[JourneySegment]:
        flights = await self._ordered_flights(flight_ids)
        return [
            JourneySegment(sequence_number=sequence_number, flight=flight)
            for sequence_number, flight in enumerate(flights, start=1)
        ]

    async def _ordered_flights(self, flight_ids: list[UUID]) -> list[Flight]:
        if not flight_ids:
            raise JourneyValidationError("A journey must contain at least one flight")
        if len(set(flight_ids)) != len(flight_ids):
            raise JourneyValidationError("A flight cannot appear more than once in a journey")

        flights = await self._repository.get_flights(flight_ids)
        flights_by_id = {flight.id: flight for flight in flights}
        if len(flights_by_id) != len(flight_ids):
            raise JourneyValidationError("One or more flights do not exist")
        ordered_flights = [flights_by_id[flight_id] for flight_id in flight_ids]

        for previous, current in zip(ordered_flights, ordered_flights[1:], strict=False):
            if previous.destination_airport_id != current.origin_airport_id:
                raise JourneyValidationError(
                    "Each flight must depart from the previous flight's arrival airport"
                )
            if current.scheduled_departure_at < previous.scheduled_arrival_at:
                raise JourneyValidationError(
                    "Each flight must depart after the previous flight arrives"
                )
        return ordered_flights

    @staticmethod
    def _to_read(journey: Journey) -> JourneyRead:
        segments = sorted(journey.segments, key=lambda segment: segment.sequence_number)
        return JourneyRead(
            id=journey.id,
            name=journey.name,
            created_at=journey.created_at,
            segments=[
                JourneySegmentRead(
                    sequence_number=segment.sequence_number,
                    flight=FlightSummaryRead.from_flight(segment.flight),
                )
                for segment in segments
            ],
        )
