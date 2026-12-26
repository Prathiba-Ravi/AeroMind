from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Response, status

from app.api.dependencies import (
    get_current_user,
    get_journey_analysis_service,
    get_journey_service,
)
from app.models import User
from app.schemas.analysis import JourneyAnalysisRead, JourneyRescueRead
from app.schemas.journeys import JourneyRead, JourneyWrite
from app.services.journey_analysis import JourneyAnalysisService
from app.services.journeys import JourneyService, JourneyValidationError

router = APIRouter(prefix="/journeys", tags=["journeys"])


@router.get("", response_model=list[JourneyRead])
async def list_journeys(
    user: Annotated[User, Depends(get_current_user)],
    service: Annotated[JourneyService, Depends(get_journey_service)],
) -> list[JourneyRead]:
    return await service.list_for_user(user.id)


@router.post("", response_model=JourneyRead, status_code=status.HTTP_201_CREATED)
async def create_journey(
    request: JourneyWrite,
    user: Annotated[User, Depends(get_current_user)],
    service: Annotated[JourneyService, Depends(get_journey_service)],
) -> JourneyRead:
    try:
        return await service.create(user.id, request)
    except JourneyValidationError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.get("/{journey_id}", response_model=JourneyRead)
async def get_journey(
    journey_id: UUID,
    user: Annotated[User, Depends(get_current_user)],
    service: Annotated[JourneyService, Depends(get_journey_service)],
) -> JourneyRead:
    journey = await service.get_for_user(journey_id, user.id)
    if journey is None:
        raise HTTPException(status_code=404, detail="Journey not found")
    return journey


@router.put("/{journey_id}", response_model=JourneyRead)
async def update_journey(
    journey_id: UUID,
    request: JourneyWrite,
    user: Annotated[User, Depends(get_current_user)],
    service: Annotated[JourneyService, Depends(get_journey_service)],
) -> JourneyRead:
    try:
        journey = await service.update(journey_id, user.id, request)
    except JourneyValidationError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    if journey is None:
        raise HTTPException(status_code=404, detail="Journey not found")
    return journey


@router.delete("/{journey_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_journey(
    journey_id: UUID,
    user: Annotated[User, Depends(get_current_user)],
    service: Annotated[JourneyService, Depends(get_journey_service)],
) -> Response:
    if not await service.delete(journey_id, user.id):
        raise HTTPException(status_code=404, detail="Journey not found")
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/{journey_id}/analysis", response_model=JourneyAnalysisRead)
async def analyze_journey(
    journey_id: UUID,
    user: Annotated[User, Depends(get_current_user)],
    service: Annotated[JourneyAnalysisService, Depends(get_journey_analysis_service)],
) -> JourneyAnalysisRead:
    analysis = await service.analyze(journey_id, user.id)
    if analysis is None:
        raise HTTPException(status_code=404, detail="Journey not found")
    return analysis


@router.post("/{journey_id}/rescue", response_model=JourneyRescueRead)
async def find_journey_rescue_options(
    journey_id: UUID,
    user: Annotated[User, Depends(get_current_user)],
    service: Annotated[JourneyAnalysisService, Depends(get_journey_analysis_service)],
) -> JourneyRescueRead:
    rescue = await service.find_rescue(journey_id, user.id)
    if rescue is None:
        raise HTTPException(status_code=404, detail="Journey not found")
    return rescue
