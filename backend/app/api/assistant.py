from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query

from app.api.dependencies import (
    get_assistant_service,
    get_current_user,
    get_llm_provider,
)
from app.core.rate_limit import PerUserRateLimiter
from app.llm import LLMProvider, LLMProviderError
from app.models import User
from app.schemas.assistant import (
    AssistantAnswerRead,
    AssistantAsk,
    AssistantHistoryItemRead,
)
from app.services.assistant import AssistantPromptTooLarge, AssistantService, GroundingError
from app.services.facts import FactsDataUnavailableError

router = APIRouter(prefix="/assistant", tags=["assistant"])
_assistant_rate_limiter = PerUserRateLimiter(requests=5, window_seconds=60)


async def enforce_assistant_rate_limit(
    user: Annotated[User, Depends(get_current_user)],
) -> None:
    retry_after = _assistant_rate_limiter.check(user.id)
    if retry_after is not None:
        raise HTTPException(
            status_code=429,
            detail="Assistant request limit exceeded; retry after the rate-limit window",
            headers={"Retry-After": str(retry_after)},
        )


@router.post("", response_model=AssistantAnswerRead)
async def ask_assistant(
    request: AssistantAsk,
    user: Annotated[User, Depends(get_current_user)],
    _rate_limit: Annotated[None, Depends(enforce_assistant_rate_limit)],
    service: Annotated[AssistantService, Depends(get_assistant_service)],
    provider: Annotated[LLMProvider, Depends(get_llm_provider)],
) -> AssistantAnswerRead:
    try:
        answer = await service.ask(user.id, request, provider)
    except AssistantPromptTooLarge as exc:
        raise HTTPException(status_code=413, detail=str(exc)) from exc
    except GroundingError as exc:
        raise HTTPException(
            status_code=502,
            detail="AI assistant returned an answer that could not be grounded",
        ) from exc
    except LLMProviderError as exc:
        raise HTTPException(
            status_code=503,
            detail="AI assistant provider is temporarily unavailable",
        ) from exc
    except FactsDataUnavailableError as exc:
        raise HTTPException(
            status_code=503,
            detail="Flight facts are temporarily unavailable",
        ) from exc
    if answer is None:
        raise HTTPException(status_code=404, detail="Journey not found")
    return answer


@router.get("/history", response_model=list[AssistantHistoryItemRead])
async def get_assistant_history(
    user: Annotated[User, Depends(get_current_user)],
    service: Annotated[AssistantService, Depends(get_assistant_service)],
    journey_id: Annotated[UUID | None, Query()] = None,
) -> list[AssistantHistoryItemRead]:
    return await service.history(user.id, journey_id)
