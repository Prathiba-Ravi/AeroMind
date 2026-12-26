import base64
from datetime import UTC, datetime, timedelta
from typing import Any

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import rsa
from fastapi.testclient import TestClient
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.auth.providers import (
    AuthenticationError,
    DevAuthenticator,
    OIDCAuthenticator,
    UnknownSigningKeyError,
)
from app.core.config import Settings
from app.main import create_app


def _base64url_integer(value: int) -> str:
    encoded = value.to_bytes((value.bit_length() + 7) // 8, "big")
    return base64.urlsafe_b64encode(encoded).rstrip(b"=").decode("ascii")


class FakeJWKSClient:
    def __init__(self, document: dict[str, Any]) -> None:
        self._keys = {
            item["kid"]: item
            for item in document["keys"]
            if isinstance(item, dict) and isinstance(item.get("kid"), str)
        }

    async def get_signing_key(self, key_id: str) -> jwt.PyJWK:
        try:
            return jwt.PyJWK.from_dict(self._keys[key_id], algorithm="RS256")
        except KeyError as exc:
            raise UnknownSigningKeyError("Token signing key is unknown") from exc


def _jwks_document(private_key: rsa.RSAPrivateKey) -> dict[str, list[dict[str, str]]]:
    public_numbers = private_key.public_key().public_numbers()
    return {
        "keys": [
            {
                "kty": "RSA",
                "use": "sig",
                "alg": "RS256",
                "kid": "local-test-key",
                "n": _base64url_integer(public_numbers.n),
                "e": _base64url_integer(public_numbers.e),
            }
        ]
    }


def _token(
    private_key: rsa.RSAPrivateKey,
    *,
    issuer: str = "https://issuer.example/",
    audience: str = "aeromind-api",
    subject: str = "auth0|test-user",
    expires_at: datetime | None = None,
) -> str:
    now = datetime.now(UTC)
    return jwt.encode(
        {
            "iss": issuer,
            "aud": audience,
            "sub": subject,
            "iat": int(now.timestamp()),
            "exp": int((expires_at or now + timedelta(minutes=5)).timestamp()),
        },
        private_key,
        algorithm="RS256",
        headers={"kid": "local-test-key"},
    )


def test_dev_authenticator_returns_fixed_user(isolated_test_database) -> None:
    async def exercise(factory: async_sessionmaker[AsyncSession]) -> None:
        async with factory() as session:
            authenticator = DevAuthenticator(session)
            first = await authenticator.authenticate(None)
            second = await authenticator.authenticate("ignored")

            assert first.id == second.id
            assert first.external_auth_id == "dev-test-user"

    isolated_test_database(exercise)


def test_oidc_authenticator_checks_signature_and_standard_claims(isolated_test_database) -> None:
    async def exercise(factory: async_sessionmaker[AsyncSession]) -> None:
        private_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
        other_private_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
        async with factory() as session:
            authenticator = OIDCAuthenticator(
                session,
                issuer="https://issuer.example/",
                audience="aeromind-api",
                jwks_client=FakeJWKSClient(_jwks_document(private_key)),
            )
            user = await authenticator.authenticate(_token(private_key))
            assert user.external_auth_id == "auth0|test-user"

            now = datetime.now(UTC)
            invalid_tokens = (
                _token(private_key, expires_at=now - timedelta(seconds=1)),
                _token(private_key, issuer="https://other.example/"),
                _token(private_key, audience="another-api"),
                _token(other_private_key),
            )
            for token in invalid_tokens:
                with pytest.raises(AuthenticationError):
                    await authenticator.authenticate(token)

            with pytest.raises(AuthenticationError):
                await authenticator.authenticate(None)

    isolated_test_database(exercise)


def test_app_refuses_dev_authentication_in_production() -> None:
    production_app = create_app(Settings(environment="production", auth_mode="dev"))

    with pytest.raises(RuntimeError, match="AUTH_MODE=dev is forbidden in production"):
        with TestClient(production_app):
            pass


def test_app_requires_oidc_configuration_at_startup() -> None:
    oidc_app = create_app(Settings(auth_mode="oidc"))

    with pytest.raises(RuntimeError, match="OIDC auth requires"):
        with TestClient(oidc_app):
            pass
