import asyncio
import json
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
MAX_AUTH_MESSAGE_LENGTH = 8192
MAX_COMMAND_LENGTH = 256


async def _receive_json_message(websocket: WebSocket, max_length: int) -> object:
    message = await websocket.receive()
    if message["type"] == "websocket.disconnect":
        raise WebSocketDisconnect(message["code"], message.get("reason", ""))
    body = message.get("text")
    if not isinstance(body, str) or len(body.encode("utf-8")) > max_length:
        raise ValueError("WebSocket message exceeds the size limit")
    return json.loads(body)


@router.websocket("/ws/alerts")
async def alert_websocket(
    websocket: WebSocket,
    session: Annotated[AsyncSession, Depends(get_db)],
) -> None:
    await websocket.accept()
    try:
        message = await asyncio.wait_for(
            _receive_json_message(websocket, MAX_AUTH_MESSAGE_LENGTH),
            timeout=AUTH_TIMEOUT_SECONDS,
        )
    except (TimeoutError, ValueError, WebSocketDisconnect):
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
            command = await _receive_json_message(websocket, MAX_COMMAND_LENGTH)
            if command == {"type": "ping"}:
                await websocket.send_json({"type": "pong"})
            else:
                await websocket.close(code=1008)
                return
    except (ValueError, WebSocketDisconnect):
        pass
    finally:
        await alert_connections.disconnect(user.id, websocket)
