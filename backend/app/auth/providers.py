import asyncio
import json
import time
from typing import Any, Protocol
from urllib.error import URLError
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

import jwt
from jwt import PyJWK
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import User

JWKS_CACHE_SECONDS = 300
JWKS_MAX_BYTES = 1_048_576
DEV_USER_ID = "dev-test-user"


class AuthenticationError(ValueError):
    pass


class UnknownSigningKeyError(AuthenticationError):
    pass


class IdentityProviderUnavailableError(RuntimeError):
    pass


class JWKSClient(Protocol):
    async def get_signing_key(self, key_id: str) -> PyJWK: ...


class Authenticator(Protocol):
    async def authenticate(self, token: str | None) -> User: ...


class HttpJWKSClient:
    def __init__(self, jwks_url: str) -> None:
        parsed_url = urlsplit(jwks_url)
        if parsed_url.scheme != "https" or not parsed_url.netloc:
            raise ValueError("OIDC_JWKS_URL must use HTTPS")
        self._jwks_url = jwks_url
        self._keys: dict[str, PyJWK] = {}
        self._expires_at = 0.0
        self._lock = asyncio.Lock()

    async def get_signing_key(self, key_id: str) -> PyJWK:
        if time.monotonic() < self._expires_at and key_id in self._keys:
            return self._keys[key_id]

        async with self._lock:
            if time.monotonic() < self._expires_at and key_id in self._keys:
                return self._keys[key_id]
            jwks = await asyncio.to_thread(self._fetch_jwks)
            keys = jwks.get("keys")
            if not isinstance(keys, list):
                raise IdentityProviderUnavailableError("JWKS response has no keys list")

            parsed_keys: dict[str, PyJWK] = {}
            for item in keys:
                if not isinstance(item, dict):
                    continue
                item_key_id = item.get("kid")
                if not isinstance(item_key_id, str):
                    continue
                if item.get("kty") != "RSA" or item.get("use", "sig") != "sig":
                    continue
                if item.get("alg", "RS256") != "RS256":
                    continue
                try:
                    parsed_keys[item_key_id] = PyJWK.from_dict(item, algorithm="RS256")
                except jwt.PyJWTError as exc:
                    raise IdentityProviderUnavailableError(
                        "JWKS response contains invalid RSA key material"
                    ) from exc

            self._keys = parsed_keys
            self._expires_at = time.monotonic() + JWKS_CACHE_SECONDS
            try:
                return self._keys[key_id]
            except KeyError as exc:
                raise UnknownSigningKeyError("Token signing key is unknown") from exc

    def _fetch_jwks(self) -> dict[str, Any]:
        request = Request(self._jwks_url, headers={"Accept": "application/json"})
        try:
            with urlopen(request, timeout=5) as response:
                body = response.read(JWKS_MAX_BYTES + 1)
        except (OSError, TimeoutError, URLError) as exc:
            raise IdentityProviderUnavailableError("Unable to retrieve signing keys") from exc
        if len(body) > JWKS_MAX_BYTES:
            raise IdentityProviderUnavailableError("JWKS response exceeds the size limit")
        try:
            document = json.loads(body)
        except (json.JSONDecodeError, UnicodeDecodeError) as exc:
            raise IdentityProviderUnavailableError("JWKS response is not valid JSON") from exc
        if not isinstance(document, dict):
            raise IdentityProviderUnavailableError("JWKS response is not an object")
        return document


class DevAuthenticator:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def authenticate(self, _token: str | None = None) -> User:
        return await get_or_create_user(self._session, DEV_USER_ID)


class OIDCAuthenticator:
    def __init__(
        self,
        session: AsyncSession,
        issuer: str,
        audience: str,
        jwks_client: JWKSClient,
    ) -> None:
        self._session = session
        self._issuer = issuer
        self._audience = audience
        self._jwks_client = jwks_client

    async def authenticate(self, token: str | None) -> User:
        if not token:
            raise AuthenticationError("Bearer token is required")
        try:
            header = jwt.get_unverified_header(token)
        except jwt.PyJWTError as exc:
            raise AuthenticationError("Bearer token is invalid") from exc
        if header.get("alg") != "RS256":
            raise AuthenticationError("Bearer token algorithm is not allowed")
        key_id = header.get("kid")
        if not isinstance(key_id, str) or not key_id:
            raise AuthenticationError("Bearer token has no signing key identifier")

        signing_key = await self._jwks_client.get_signing_key(key_id)
        try:
            claims = jwt.decode(
                token,
                signing_key.key,
                algorithms=["RS256"],
                audience=self._audience,
                issuer=self._issuer,
                options={"require": ["exp", "iss", "aud", "sub"]},
            )
        except jwt.PyJWTError as exc:
            raise AuthenticationError("Bearer token is invalid or expired") from exc

        subject = claims.get("sub")
        if not isinstance(subject, str) or not subject:
            raise AuthenticationError("Bearer token has no subject")
        return await get_or_create_user(self._session, subject)


async def get_or_create_user(session: AsyncSession, external_auth_id: str) -> User:
    user = await session.scalar(select(User).where(User.external_auth_id == external_auth_id))
    if user is not None:
        return user

    user = User(external_auth_id=external_auth_id)
    session.add(user)
    try:
        await session.commit()
    except IntegrityError:
        await session.rollback()
        user = await session.scalar(select(User).where(User.external_auth_id == external_auth_id))
        if user is None:
            raise
    return user
