import re
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.llm import LLMProvider
from app.llm.grounding import GROUNDED_SYSTEM_INSTRUCTION, build_grounded_prompt
from app.models import ChatMessage
from app.models.enums import MessageRole
from app.schemas.assistant import (
    AssistantAnswerRead,
    AssistantAsk,
    AssistantHistoryItemRead,
    FactItem,
    FactsBundle,
)
from app.services.facts import FactsBundleService

_CITATION_PATTERN = re.compile(r"\[([^\[\]]+)]")


class AssistantService:
    def __init__(
        self,
        session: AsyncSession,
        facts_service: FactsBundleService,
    ) -> None:
        self._session = session
        self._facts_service = facts_service

    async def ask(
        self,
        user_id: UUID,
        request: AssistantAsk,
        provider: LLMProvider,
    ) -> AssistantAnswerRead | None:
        bundle = FactsBundle(journey_id=request.journey_id, facts=[])
        if request.journey_id is not None:
            loaded = await self._facts_service.build(request.journey_id, user_id)
            if loaded is None:
                return None
            bundle = loaded

        await self._session.commit()
        answer = await provider.generate(
            build_grounded_prompt(request.message, bundle),
            system_instruction=GROUNDED_SYSTEM_INSTRUCTION,
        )
        references = _cited_facts(answer, bundle.facts)
        user_message = ChatMessage(
            user_id=user_id,
            journey_id=request.journey_id,
            role=MessageRole.USER,
            content=request.message,
        )
        assistant_message = ChatMessage(
            user_id=user_id,
            journey_id=request.journey_id,
            role=MessageRole.ASSISTANT,
            content=answer,
            fact_references=[reference.model_dump(mode="json") for reference in references],
        )
        self._session.add_all([user_message, assistant_message])
        await self._session.flush()
        await self._session.commit()
        return AssistantAnswerRead(
            journey_id=request.journey_id,
            answer=answer,
            references=references,
            created_at=assistant_message.created_at,
        )

    async def history(
        self,
        user_id: UUID,
        journey_id: UUID | None = None,
        limit: int = 100,
    ) -> list[AssistantHistoryItemRead]:
        statement = select(ChatMessage).where(ChatMessage.user_id == user_id)
        if journey_id is not None:
            statement = statement.where(ChatMessage.journey_id == journey_id)
        rows = (
            await self._session.scalars(
                statement.order_by(ChatMessage.created_at.desc(), ChatMessage.id.desc()).limit(
                    limit
                )
            )
        ).all()
        return [
            AssistantHistoryItemRead.model_validate(message)
            for message in reversed(rows)
        ]


def _cited_facts(answer: str, facts: list[FactItem]) -> list[FactItem]:
    citations = set(_CITATION_PATTERN.findall(answer))
    return [fact for fact in facts if fact.reference_id in citations]


__all__ = ["AssistantService"]
