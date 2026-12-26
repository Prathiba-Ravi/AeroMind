import pytest
from pydantic import ValidationError
from sqlalchemy.engine import make_url

from app.core.config import Settings


def test_postgresql_urls_use_asyncpg_driver() -> None:
    settings = Settings(
        database_url="postgresql+psycopg://user:pass@localhost/aeromind",
        test_database_url="postgresql://user:pass@localhost/aeromind_test",
    )

    assert make_url(settings.database_url).drivername == "postgresql+asyncpg"
    assert make_url(settings.test_database_url).drivername == "postgresql+asyncpg"


def test_poll_interval_can_be_disabled_but_not_negative() -> None:
    assert Settings(poll_interval_seconds=0).poll_interval_seconds == 0
    with pytest.raises(ValidationError):
        Settings(poll_interval_seconds=-1)
