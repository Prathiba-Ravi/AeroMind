from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException

from app.api.dependencies import get_current_user, get_dev_simulation_service
from app.models import User
from app.models.enums import FlightStatus
from app.schemas.simulation import SimulateDisruptionRead, SimulateDisruptionRequest
from app.services.dev_simulation import DevSimulationService

router = APIRouter(prefix="/dev", tags=["development"])


@router.post("/simulate-disruption", response_model=SimulateDisruptionRead)
async def simulate_disruption(
    request: SimulateDisruptionRequest,
    _user: Annotated[User, Depends(get_current_user)],
    service: Annotated[DevSimulationService, Depends(get_dev_simulation_service)],
) -> SimulateDisruptionRead:
    simulated = await service.simulate_delay(request.flight_id)
    if simulated is None:
        raise HTTPException(status_code=404, detail="Flight not found")
    if not simulated:
        raise HTTPException(
            status_code=409,
            detail="Only scheduled mock flights can be used for delay simulation",
        )
    return SimulateDisruptionRead(
        flight_id=request.flight_id,
        status=FlightStatus.DELAYED,
        message="Simulated 30-minute delay; the poller will record the change.",
    )
