import argparse
import asyncio
from collections.abc import Callable
from datetime import date

from sqlalchemy import delete, text
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.config import get_settings
from app.db.session import get_session_factory
from app.models import Alert, DisruptionEvent, FlightSnapshot, Journey
from scripts.seed_mock_data import seed_mock_data


def _require_non_production(environment: str) -> None:
    if environment == "production":
        raise RuntimeError("reset-dev-data refuses to run when ENVIRONMENT=production")


def _database_name(database_url: str | None) -> str:
    if not database_url:
        raise RuntimeError("DATABASE_URL is not configured")
    name = make_url(database_url).database
    if not name:
        raise RuntimeError("DATABASE_URL must include a database name")
    return name


async def reset_dev_data(
    session_factory: async_sessionmaker[AsyncSession] | None = None,
    start_date: date | None = None,
) -> dict[str, dict[str, int]]:
    settings = get_settings()
    _require_non_production(settings.environment)
    _database_name(settings.database_url)
    factory = session_factory or get_session_factory()

    async with factory() as session:
        cleared: dict[str, int] = {}
        for name, model in (
            ("alerts", Alert),
            ("journeys", Journey),
            ("events", DisruptionEvent),
            ("snapshots", FlightSnapshot),
        ):
            if model is FlightSnapshot:
                await session.execute(text("SET LOCAL aeromind.allow_snapshot_reset = 'on'"))
            result = await session.execute(delete(model))
            cleared[name] = result.rowcount or 0
        await session.commit()

    seeded = await seed_mock_data(factory, start_date)
    return {"cleared": cleared, "seeded": seeded}


async def main(yes: bool = False, input_fn: Callable[[str], str] = input) -> None:
    settings = get_settings()
    _require_non_production(settings.environment)
    name = _database_name(settings.database_url)
    print(f"Target database: {name}")
    if not yes:
        confirmation = input_fn(
            f"This resets development data in {name}. Type the database name to continue: "
        )
        if confirmation != name:
            raise SystemExit("Reset cancelled.")

    counts = await reset_dev_data()
    for section, section_counts in counts.items():
        for kind, count in section_counts.items():
            print(f"{section} {kind}: {count}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(
        description="Clear development data in DATABASE_URL and reseed mock data."
    )
    parser.add_argument(
        "--yes",
        action="store_true",
        help="Skip the database-name confirmation prompt.",
    )
    asyncio.run(main(yes=parser.parse_args().yes))
