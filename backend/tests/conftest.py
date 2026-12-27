import asyncio
import os
from collections.abc import Awaitable, Callable

import pytest
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.config import get_settings
from app.db.base import Base


def pytest_configure() -> None:
    os.environ["POLL_INTERVAL_SECONDS"] = "0"


@pytest.fixture
def isolated_test_database() -> Callable[
    [Callable[[async_sessionmaker[AsyncSession]], Awaitable[None]]],
    None,
]:
    url = get_settings().test_database_url
    if not url:
        pytest.skip("Set TEST_DATABASE_URL to use the aeromind_test database")
    if make_url(url).database != "aeromind_test":
        raise RuntimeError("TEST_DATABASE_URL must point to the aeromind_test database")

    def run(operation: Callable[[async_sessionmaker[AsyncSession]], Awaitable[None]]) -> None:
        async def isolated_run() -> None:
            engine = create_async_engine(url, pool_pre_ping=True)
            try:
                async with engine.begin() as connection:
                    await connection.run_sync(Base.metadata.create_all)
                async with engine.connect() as connection:
                    outer_transaction = await connection.begin()
                    session_factory = async_sessionmaker(
                        bind=connection,
                        expire_on_commit=False,
                        join_transaction_mode="create_savepoint",
                    )
                    try:
                        await operation(session_factory)
                    finally:
                        await outer_transaction.rollback()
            finally:
                await engine.dispose()

        asyncio.run(isolated_run())

    return run
