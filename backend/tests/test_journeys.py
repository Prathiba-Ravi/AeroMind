from datetime import date, timedelta
from uuid import UUID, uuid4

import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.models import (
    Airline,
    Airport,
    DataSource,
    Flight,
    FlightStatus,
    Journey,
    RiskLevel,
    User,
)
from app.providers.flights import MockProvider
from app.schemas.journeys import JourneyWrite
from app.services.journey_analysis import JourneyAnalysisService
from app.services.journeys import JourneyService, JourneyValidationError
from scripts.seed_mock_data import seed_mock_data


async def _seeded_flight_ids(
    session: AsyncSession,
    flight_numbers: list[str],
) -> dict[str, UUID]:
    flights = (
        await session.scalars(select(Flight).where(Flight.flight_number.in_(flight_numbers)))
    ).all()
    return {flight.flight_number: flight.id for flight in flights}


def test_journey_crud_is_scoped_to_owner(isolated_test_database) -> None:
    async def exercise(factory: async_sessionmaker[AsyncSession]) -> None:
        await seed_mock_data(factory, date(2027, 1, 1))
        async with factory() as session:
            owner = User(external_auth_id="journey-owner")
            other_user = User(external_auth_id="journey-other")
            session.add_all([owner, other_user])
            await session.flush()
            flight_ids = await _seeded_flight_ids(session, ["SMP1-001", "SMP2-002"])
            request = JourneyWrite(
                name="  Sample trip  ",
                segments=[flight_ids["SMP1-001"], flight_ids["SMP2-002"]],
            )
            service = JourneyService(session)

            created = await service.create(owner.id, request)
            assert created.name == "Sample trip"
            assert [segment.sequence_number for segment in created.segments] == [1, 2]
            assert created.segments[0].flight.destination.iata_code == "LAX"

            assert await service.get_for_user(created.id, other_user.id) is None
            assert await service.list_for_user(other_user.id) == []
            assert await service.delete(created.id, other_user.id) is False

            updated = await service.update(
                created.id,
                owner.id,
                JourneyWrite(name="Updated trip", segments=[flight_ids["SMP1-001"]]),
            )
            assert updated is not None
            assert updated.name == "Updated trip"
            assert len(updated.segments) == 1
            restored = await service.update(created.id, owner.id, request)
            assert restored is not None
            assert len(restored.segments) == 2
            assert await service.delete(created.id, owner.id) is True
            assert await service.get_for_user(created.id, owner.id) is None

    isolated_test_database(exercise)


def test_journey_creation_rejects_disconnected_or_out_of_order_flights(
    isolated_test_database,
) -> None:
    async def exercise(factory: async_sessionmaker[AsyncSession]) -> None:
        await seed_mock_data(factory, date(2027, 1, 1))
        async with factory() as session:
            owner = User(external_auth_id="journey-validation-owner")
            session.add(owner)
            await session.flush()
            flight_ids = await _seeded_flight_ids(
                session,
                ["SMP1-001", "SMP2-002", "SMP2-006"],
            )
            service = JourneyService(session)

            with pytest.raises(JourneyValidationError, match="arrival airport"):
                await service.create(
                    owner.id,
                    JourneyWrite(
                        name="Disconnected",
                        segments=[flight_ids["SMP1-001"], flight_ids["SMP2-006"]],
                    ),
                )
            with pytest.raises(JourneyValidationError, match="do not exist"):
                await service.create(
                    owner.id,
                    JourneyWrite(name="Missing flight", segments=[uuid4()]),
                )

            first_flight = await session.scalar(
                select(Flight).where(Flight.id == flight_ids["SMP1-001"])
            )
            lax = await session.scalar(select(Airport).where(Airport.iata_code == "LAX"))
            ord_airport = await session.scalar(select(Airport).where(Airport.iata_code == "ORD"))
            airline = await session.scalar(select(Airline).where(Airline.code == "SMP2"))
            assert first_flight is not None and lax is not None
            assert ord_airport is not None and airline is not None
            early_flight = Flight(
                airline=airline,
                flight_number="EARLY-LAX-ORD",
                origin_airport=lax,
                destination_airport=ord_airport,
                scheduled_departure_at=first_flight.scheduled_arrival_at - timedelta(minutes=1),
                scheduled_arrival_at=first_flight.scheduled_arrival_at + timedelta(hours=2),
                status=FlightStatus.SCHEDULED,
                data_source=DataSource.MOCK,
            )
            session.add(early_flight)
            await session.flush()

            with pytest.raises(JourneyValidationError, match="depart after"):
                await service.create(
                    owner.id,
                    JourneyWrite(
                        name="Out of order",
                        segments=[flight_ids["SMP1-001"], early_flight.id],
                    ),
                )

    isolated_test_database(exercise)


def test_journey_analysis_and_rescue_use_latest_flight_estimates(
    isolated_test_database,
) -> None:
    async def exercise(factory: async_sessionmaker[AsyncSession]) -> None:
        await seed_mock_data(factory, date(2027, 1, 1))
        async with factory() as session:
            journey = await session.scalar(
                select(Journey).where(
                    Journey.name == "Sample JFK-LAX-ORD tight connection"
                )
            )
            assert journey is not None
            service = JourneyAnalysisService(session, MockProvider(session))

            analysis = await service.analyze(journey.id, journey.user_id)
            assert analysis is not None
            assert analysis.notice == (
                "This analysis is informational; any rescue alternatives are possible "
                "and not confirmed bookable."
            )
            assert len(analysis.connections) == 1
            connection = analysis.connections[0]
            assert connection.inbound_sequence == 1
            assert connection.outbound_sequence == 2
            assert connection.buffer_minutes == -10
            assert connection.risk_level is RiskLevel.MISSED

            rescue = await service.find_rescue(journey.id, journey.user_id)
            assert rescue is not None
            assert len(rescue.connections) == 1
            assert rescue.connections[0].risk_level is RiskLevel.MISSED
            assert rescue.connections[0].options
            assert all(
                option.possible_not_confirmed_bookable
                for option in rescue.connections[0].options
            )

            assert await service.analyze(journey.id, uuid4()) is None

    isolated_test_database(exercise)
