import asyncio
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from app.api.dependencies import get_db
from app.api.websockets import MAX_AUTH_MESSAGE_LENGTH
from app.auth.providers import AuthenticationError
from app.main import app
from app.models import User
from app.realtime.manager import AlertConnectionManager


class FakeWebSocket:
    def __init__(self, fail: bool = False) -> None:
        self.messages: list[dict[str, object]] = []
        self.fail = fail

    async def send_json(self, message: dict[str, object]) -> None:
        if self.fail:
            raise RuntimeError("socket closed")
        self.messages.append(message)


class StubAuthenticator:
    def __init__(self, user: User | None = None) -> None:
        self.user = user

    async def authenticate(self, token: str | None) -> User:
        if token != "test-token" or self.user is None:
            raise AuthenticationError("Bearer token is invalid")
        return self.user


async def _empty_db():
    yield None


def test_websocket_authenticates_before_sending_alert_stream(monkeypatch) -> None:
    user = User(id=uuid4(), external_auth_id="websocket-user")
    monkeypatch.setattr(
        "app.api.websockets.get_authenticator",
        lambda _session: StubAuthenticator(user),
    )
    app.dependency_overrides[get_db] = _empty_db

    try:
        with TestClient(app) as client:
            with client.websocket_connect("/ws/alerts") as websocket:
                websocket.send_json({"type": "auth", "token": "test-token"})
                assert websocket.receive_json() == {"type": "ready"}
                websocket.send_json({"type": "ping"})
                assert websocket.receive_json() == {"type": "pong"}
    finally:
        app.dependency_overrides.clear()


def test_websocket_closes_invalid_authentication(monkeypatch) -> None:
    monkeypatch.setattr(
        "app.api.websockets.get_authenticator",
        lambda _session: StubAuthenticator(),
    )
    app.dependency_overrides[get_db] = _empty_db

    try:
        with TestClient(app) as client:
            with client.websocket_connect("/ws/alerts") as websocket:
                websocket.send_json({"type": "auth", "token": "invalid"})
                with pytest.raises(WebSocketDisconnect) as disconnect:
                    websocket.receive_json()
                assert disconnect.value.code == 4401
    finally:
        app.dependency_overrides.clear()


def test_websocket_rejects_oversized_auth_message() -> None:
    app.dependency_overrides[get_db] = _empty_db
    try:
        with TestClient(app) as client:
            with client.websocket_connect("/ws/alerts") as websocket:
                websocket.send_text("x" * (MAX_AUTH_MESSAGE_LENGTH + 1))
                with pytest.raises(WebSocketDisconnect) as disconnect:
                    websocket.receive_json()
                assert disconnect.value.code == 4401
    finally:
        app.dependency_overrides.clear()


def test_alert_manager_only_publishes_to_target_user_and_prunes_closed_clients() -> None:
    async def exercise() -> None:
        manager = AlertConnectionManager()
        first_user, second_user = uuid4(), uuid4()
        first_socket = FakeWebSocket()
        closed_socket = FakeWebSocket(fail=True)
        other_socket = FakeWebSocket()
        await manager.connect(first_user, first_socket)
        await manager.connect(first_user, closed_socket)
        await manager.connect(second_user, other_socket)

        await manager.publish(first_user, {"type": "alert.created"})
        await manager.publish(second_user, {"type": "alert.created"})
        await manager.publish(first_user, {"type": "alert.created"})

        assert first_socket.messages == [
            {"type": "alert.created"},
            {"type": "alert.created"},
        ]
        assert other_socket.messages == [{"type": "alert.created"}]

    asyncio.run(exercise())
