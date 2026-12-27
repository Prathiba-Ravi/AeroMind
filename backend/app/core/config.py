from functools import lru_cache
from typing import Literal

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy.engine import make_url


class Settings(BaseSettings):
    """Application settings loaded from environment variables and .env."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "aeromind-api"
    app_version: str = "0.1.0"
    environment: Literal["development", "staging", "production"] = "development"
    auth_mode: Literal["dev", "oidc"] = "dev"
    log_level: str = "INFO"
    cors_origins: list[str] = ["http://localhost:5173"]
    poll_interval_seconds: int = Field(default=60, ge=0)
    database_url: str | None = None
    test_database_url: str | None = None
    oidc_jwks_url: str | None = None
    oidc_issuer: str | None = None
    oidc_audience: str | None = None
    gemini_api_key: str | None = None
    gemini_model: str = "gemini-3.8-flash"
    gemini_timeout_seconds: int = Field(default=20, ge=1, le=120)
    aerodatabox_api_key: str | None = None
    aerodatabox_timeout_seconds: int = Field(default=8, ge=1, le=30)

    @field_validator("database_url", "test_database_url")
    @classmethod
    def use_asyncpg_for_postgresql(cls, value: str | None) -> str | None:
        if value is None:
            return None
        url = make_url(value)
        if url.drivername in {"postgresql", "postgresql+psycopg"}:
            return url.set(drivername="postgresql+asyncpg").render_as_string(hide_password=False)
        return value


@lru_cache
def get_settings() -> Settings:
    return Settings()
