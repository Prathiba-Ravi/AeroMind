from functools import lru_cache
from typing import Annotated

from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.providers import (
    AuthenticationError,
    Authenticator,
    DevAuthenticator,
    HttpJWKSClient,
    IdentityProviderUnavailableError,
    OIDCAuthenticator,
)
from app.core.config import get_settings
from app.db.session import get_db
from app.llm import GeminiProvider, LLMConfigurationError, LLMProvider
from app.models import User
from app.providers.flights import FlightDataProvider, MockFlightDataProvider, MockProvider
from app.services.alerts import AlertService
from app.services.assistant import AssistantService
from app.services.dev_simulation import DevSimulationService
from app.services.facts import FactsBundleService
from app.services.journey_analysis import JourneyAnalysisService
from app.services.journeys import JourneyService

bearer_scheme = HTTPBearer(auto_error=False)


def get_flight_data_provider(
    session: Annotated[AsyncSession, Depends(get_db)],
) -> FlightDataProvider:
    return MockProvider(session)


def get_mock_flight_data_provider(
    session: Annotated[AsyncSession, Depends(get_db)],
) -> MockFlightDataProvider:
    return MockProvider(session)


def get_llm_provider() -> LLMProvider:
    settings = get_settings()
    if not settings.gemini_api_key:
        raise HTTPException(
            status_code=503,
            detail="AI assistant unavailable: GEMINI_API_KEY is not configured",
        )
    try:
        return GeminiProvider(
            api_key=settings.gemini_api_key,
            model=settings.gemini_model,
            timeout_seconds=settings.gemini_timeout_seconds,
        )
    except LLMConfigurationError as exc:
        raise HTTPException(
            status_code=503,
            detail="AI assistant configuration is invalid",
        ) from exc


def get_journey_service(
    session: Annotated[AsyncSession, Depends(get_db)],
) -> JourneyService:
    return JourneyService(session)


def get_journey_analysis_service(
    session: Annotated[AsyncSession, Depends(get_db)],
    provider: Annotated[FlightDataProvider, Depends(get_flight_data_provider)],
) -> JourneyAnalysisService:
    return JourneyAnalysisService(session, provider)


def get_facts_bundle_service(
    session: Annotated[AsyncSession, Depends(get_db)],
    provider: Annotated[FlightDataProvider, Depends(get_flight_data_provider)],
) -> FactsBundleService:
    return FactsBundleService(session, provider)


def get_assistant_service(
    session: Annotated[AsyncSession, Depends(get_db)],
    facts_service: Annotated[FactsBundleService, Depends(get_facts_bundle_service)],
) -> AssistantService:
    return AssistantService(session, facts_service)


def get_alert_service(
    session: Annotated[AsyncSession, Depends(get_db)],
) -> AlertService:
    return AlertService(session)


def get_dev_simulation_service(
    session: Annotated[AsyncSession, Depends(get_db)],
    provider: Annotated[MockFlightDataProvider, Depends(get_mock_flight_data_provider)],
) -> DevSimulationService:
    return DevSimulationService(session, provider)


@lru_cache(maxsize=8)
def _get_jwks_client(jwks_url: str) -> HttpJWKSClient:
    return HttpJWKSClient(jwks_url)


def get_authenticator(
    session: Annotated[AsyncSession, Depends(get_db)],
) -> Authenticator:
    settings = get_settings()
    if settings.auth_mode == "dev":
        return DevAuthenticator(session)
    if not settings.oidc_issuer or not settings.oidc_audience or not settings.oidc_jwks_url:
        raise RuntimeError("OIDC auth requires OIDC_ISSUER, OIDC_AUDIENCE, and OIDC_JWKS_URL")
    return OIDCAuthenticator(
        session,
        issuer=settings.oidc_issuer,
        audience=settings.oidc_audience,
        jwks_client=_get_jwks_client(settings.oidc_jwks_url),
    )


async def get_current_user(
    credentials: Annotated[
        HTTPAuthorizationCredentials | None,
        Depends(bearer_scheme),
    ],
    authenticator: Annotated[Authenticator, Depends(get_authenticator)],
) -> User:
    token = credentials.credentials if credentials else None
    try:
        return await authenticator.authenticate(token)
    except AuthenticationError as exc:
        raise HTTPException(
            status_code=401,
            detail=str(exc),
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc
    except IdentityProviderUnavailableError as exc:
        raise HTTPException(
            status_code=503,
            detail="Identity provider is temporarily unavailable",
        ) from exc
