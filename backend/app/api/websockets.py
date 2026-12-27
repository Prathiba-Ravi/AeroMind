import asyncio
from json import JSONDecodeError
from typing import Annotated

from fastapi import APIRouter, Depends, WebSocket
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.websockets import WebSocketDisconnect

from app.api.dependencies import get_authenticator, get_db
from app.auth.providers import AuthenticationError, IdentityProviderUnavailableError
from app.models import User
from app.realtime import alert_connections

router = APIRouter(tags=["realtime"])
AUTH_TIMEOUT_SECONDS = 5
MAX_AUTH_TOKEN_LENGTH = 4096


@router.websocket("/ws/alerts")
async def alert_websocket(
    websocket: WebSocket,
    session: Annotated[AsyncSession, Depends(get_db)],
) -> None:
    await websocket.accept()
    try:
        message = await asyncio.wait_for(
            websocket.receive_json(),
            timeout=AUTH_TIMEOUT_SECONDS,
        )
    except (TimeoutError, WebSocketDisconnect, JSONDecodeError):
        await websocket.close(code=4401)
        return

    if (
        not isinstance(message, dict)
        or message.get("type") != "auth"
        or not isinstance(message.get("token"), str)
        or len(message["token"]) > MAX_AUTH_TOKEN_LENGTH
    ):
        await websocket.close(code=4401)
        return

    try:
        user: User = await get_authenticator(session).authenticate(message["token"])
    except AuthenticationError:
        await websocket.close(code=4401)
        return
    except IdentityProviderUnavailableError:
        await websocket.close(code=1013)
        return

    await alert_connections.connect(user.id, websocket)
    try:
        await websocket.send_json({"type": "ready"})
        while True:
            command = await websocket.receive_json()
            if command == {"type": "ping"}:
                await websocket.send_json({"type": "pong"})
            else:
                await websocket.close(code=1008)
                return
    except (WebSocketDisconnect, JSONDecodeError):
        pass
    finally:
        await alert_connections.disconnect(user.id, websocket)
