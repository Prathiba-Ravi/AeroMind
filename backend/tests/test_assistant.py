import asyncio
import json
from datetime import date
from uuid import uuid4

import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.models import ChatMessage, Journey
from app.providers.flights import MockProvider
from app.schemas.assistant import ASSISTANT_NOTICE, AssistantAsk, FactItem, FactsBundle
from app.services.assistant import (
    AssistantPromptTooLarge,
    AssistantService,
    GroundingError,
    _cited_facts,
)
from app.services.facts import FactsBundleService
from scripts.seed_mock_data import seed_mock_data


class FakeProvider:
    def __init__(self) -> None:
        self.calls = 0
        self.last_system_instruction: str | None = None

    async def generate(self, prompt: str, *, system_instruction: str | None = None) -> str:
        self.calls += 1
        self.last_system_instruction = system_instruction
        facts = json.loads(prompt)["facts"]["facts"]
        references = [fact["reference_id"] for fact in facts]
        return (
            f"The cited sample facts are available "
            f"{''.join(f'[{ref}]' for ref in references)}."
        )


def test_assistant_persists_messages_and_only_resolves_valid_citations(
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
            journey_id = journey.id
            user_id = journey.user_id
            provider = FakeProvider()
            service = AssistantService(
                session,
                FactsBundleService(session, MockProvider(session)),
            )

            response = await service.ask(
                user_id,
                AssistantAsk(message="What are my connection facts?", journey_id=journey_id),
                provider,
            )

            assert response is not None
            assert response.journey_id == journey_id
            assert response.notice == ASSISTANT_NOTICE
            assert len(response.references) == 3
            assert all(
                reference.reference_id in response.answer for reference in response.references
            )
            assert provider.calls == 1
            assert "Cite every factual statement" in provider.last_system_instruction
            messages = (
                await session.scalars(
                    select(ChatMessage)
                    .where(ChatMessage.user_id == user_id)
                    .order_by(ChatMessage.created_at, ChatMessage.id)
                )
            ).all()
            assert [message.role.value for message in messages] == ["user", "assistant"]
            assert messages[0].content == "What are my connection facts?"
            assert len(messages[1].fact_references) == 3
            history = await service.history(user_id, journey_id)
            assert [message.content for message in history] == [
                "What are my connection facts?",
                response.answer,
            ]
            assert history[0].notice is None
            assert history[1].notice == ASSISTANT_NOTICE

    isolated_test_database(exercise)


def test_assistant_rejects_unknown_or_missing_citations() -> None:
    fact = FactItem(
        reference_id="flight:known",
        kind="flight",
        source_id=None,
        summary="Known sample fact",
        data={"status": "scheduled"},
    )

    with pytest.raises(GroundingError, match="not provided"):
        _cited_facts("The flight is delayed [flight:unknown].", [fact])
    with pytest.raises(GroundingError, match="did not cite"):
        _cited_facts("The flight is delayed.", [fact])


def test_assistant_rejects_oversized_facts_before_calling_provider() -> None:
    class LargeFactsService:
        async def build(self, journey_id, _user_id):
            return FactsBundle(
                journey_id=journey_id,
                facts=[
                    FactItem(
                        reference_id="flight:known",
                        kind="flight",
                        source_id=None,
                        summary="Large fact",
                        data={"details": "x" * 101_000},
                    )
                ],
            )

    journey_id, user_id = uuid4(), uuid4()
    provider = FakeProvider()
    service = AssistantService(None, LargeFactsService())

    with pytest.raises(AssistantPromptTooLarge, match="request size limit"):
        asyncio.run(
            service.ask(
                user_id,
                AssistantAsk(message="Explain", journey_id=journey_id),
                provider,
            )
        )
    assert provider.calls == 0


def test_assistant_does_not_answer_for_another_users_journey(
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
            provider = FakeProvider()
            service = AssistantService(
                session,
                FactsBundleService(session, MockProvider(session)),
            )

            result = await service.ask(
                uuid4(),
                AssistantAsk(message="Show me their itinerary", journey_id=journey.id),
                provider,
            )

            assert result is None
            assert provider.calls == 0
            assert await session.scalar(select(ChatMessage)) is None

    isolated_test_database(exercise)
