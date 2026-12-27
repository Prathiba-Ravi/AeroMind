import asyncio
import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from urllib.parse import urlsplit

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

from app.api.airports import router as airports_router
from app.api.alerts import router as alerts_router
from app.api.assistant import router as assistant_router
from app.api.dev import router as dev_router
from app.api.flights import router as flights_router
from app.api.journeys import router as journeys_router
from app.api.live_flights import router as live_flights_router
from app.api.websockets import router as websockets_router
from app.auth.providers import DEV_USER_ID
from app.core.config import Settings, get_settings
from app.core.errors import install_api_error_handlers
from app.core.logging import configure_logging
from app.db.session import get_engine, get_session_factory
from app.providers.flights import MockProvider
from app.services.polling import FlightPollService

settings = get_settings()
configure_logging(settings.log_level)
logger = logging.getLogger(__name__)


def create_app(app_settings: Settings | None = None) -> FastAPI:
    app_settings = app_settings or settings

    @asynccontextmanager
    async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
        if app_settings.auth_mode == "dev" and app_settings.environment == "production":
            raise RuntimeError("AUTH_MODE=dev is forbidden in production")
        if app_settings.auth_mode == "oidc" and not all(
            (app_settings.oidc_issuer, app_settings.oidc_audience, app_settings.oidc_jwks_url)
        ):
            raise RuntimeError(
                "OIDC auth requires OIDC_ISSUER, OIDC_AUDIENCE, and OIDC_JWKS_URL"
            )
        if (
            app_settings.auth_mode == "oidc"
            and app_settings.oidc_jwks_url
            and (
                urlsplit(app_settings.oidc_jwks_url).scheme != "https"
                or not urlsplit(app_settings.oidc_jwks_url).netloc
            )
        ):
            raise RuntimeError("OIDC_JWKS_URL must be an HTTPS URL")
        if (
            app_settings.auth_mode == "oidc"
            and app_settings.oidc_issuer
            and (
                urlsplit(app_settings.oidc_issuer).scheme != "https"
                or not urlsplit(app_settings.oidc_issuer).netloc
            )
        ):
            raise RuntimeError("OIDC_ISSUER must be an HTTPS URL")
        logger.info(
            "Starting %s v%s (env=%s)",
            app_settings.app_name,
            app_settings.app_version,
            app_settings.environment,
        )
        if app_settings.auth_mode == "dev":
            logger.warning(
                "AUTH_MODE=dev is active; all requests use fixed user %s",
                DEV_USER_ID,
            )
        poll_task = None
        if app_settings.poll_interval_seconds > 0:
            poll_task = asyncio.create_task(
                _poll_periodically(app_settings.poll_interval_seconds),
                name="aeromind-flight-poller",
            )
        try:
            yield
        finally:
            if poll_task is not None:
                poll_task.cancel()
                try:
                    await poll_task
                except asyncio.CancelledError:
                    pass
            logger.info("Shutting down %s", app_settings.app_name)

    app = FastAPI(
        title="AeroMind API",
        version=app_settings.app_version,
        lifespan=lifespan,
    )
    install_api_error_handlers(app)
    app.include_router(airports_router)
    app.include_router(flights_router)
    app.include_router(live_flights_router)
    app.include_router(journeys_router)
    app.include_router(alerts_router)
    app.include_router(assistant_router)
    app.include_router(websockets_router)
    if app_settings.environment != "production":
        app.include_router(dev_router)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=app_settings.cors_origins,
        allow_credentials=False,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type"],
    )

    @app.get("/health", tags=["system"])
    async def health_check() -> dict[str, str]:
        """Liveness probe returning service identity and version."""
        return {
            "status": "ok",
            "service": app_settings.app_name,
            "version": app_settings.app_version,
        }

    @app.get("/health/db", tags=["system"])
    async def database_health_check() -> dict[str, str]:
        """Check that the configured database accepts a simple query."""
        try:
            async with get_engine().connect() as connection:
                await connection.execute(text("SELECT 1"))
        except (RuntimeError, SQLAlchemyError) as exc:
            logger.exception("Database health check failed")
            raise HTTPException(
                status_code=503,
                detail="Database unavailable; see server logs for the connection error",
            ) from exc
        return {"status": "ok", "database": "ok"}

    return app


async def _poll_periodically(interval_seconds: int) -> None:
    while True:
        try:
            async with get_session_factory()() as session:
                result = await FlightPollService(session, MockProvider(session)).poll_once()
            if result.snapshots_added:
                logger.info(
                    "Flight poll recorded %s snapshots and %s disruption events",
                    result.snapshots_added,
                    result.events_created,
                )
        except (RuntimeError, SQLAlchemyError):
            logger.exception("Flight polling cycle failed")
        await asyncio.sleep(interval_seconds)


app = create_app()
