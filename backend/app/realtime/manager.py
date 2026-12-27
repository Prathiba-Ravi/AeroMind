from collections import defaultdict
from typing import Protocol
from uuid import UUID

from starlette.websockets import WebSocketDisconnect


class AlertSocket(Protocol):
    async def send_json(self, data: object) -> None: ...


class AlertConnectionManager:
    def __init__(self) -> None:
        self._connections: dict[UUID, set[AlertSocket]] = defaultdict(set)

    async def connect(self, user_id: UUID, websocket: AlertSocket) -> None:
        self._connections[user_id].add(websocket)

    async def disconnect(self, user_id: UUID, websocket: AlertSocket) -> None:
        connections = self._connections.get(user_id)
        if connections is None:
            return
        connections.discard(websocket)
        if not connections:
            self._connections.pop(user_id, None)

    async def publish(self, user_id: UUID, message: dict[str, object]) -> None:
        for websocket in tuple(self._connections.get(user_id, ())):
            try:
                await websocket.send_json(message)
            except (OSError, RuntimeError, WebSocketDisconnect):
                await self.disconnect(user_id, websocket)


alert_connections = AlertConnectionManager()

__all__ = ["AlertConnectionManager", "alert_connections"]
