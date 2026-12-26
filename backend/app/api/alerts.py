from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException

from app.api.dependencies import get_alert_service, get_current_user
from app.models import User
from app.schemas.alerts import AlertRead
from app.services.alerts import AlertService

router = APIRouter(prefix="/alerts", tags=["alerts"])


@router.get("", response_model=list[AlertRead])
async def list_alerts(
    user: Annotated[User, Depends(get_current_user)],
    service: Annotated[AlertService, Depends(get_alert_service)],
) -> list[AlertRead]:
    return await service.list_for_user(user.id)


@router.patch("/{alert_id}/read", response_model=AlertRead)
async def mark_alert_read(
    alert_id: UUID,
    user: Annotated[User, Depends(get_current_user)],
    service: Annotated[AlertService, Depends(get_alert_service)],
) -> AlertRead:
    alert = await service.mark_read(alert_id, user.id)
    if alert is None:
        raise HTTPException(status_code=404, detail="Alert not found")
    return alert
