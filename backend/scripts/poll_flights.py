import asyncio

from app.db.session import get_session_factory
from app.providers.flights import MockProvider
from app.services.polling import FlightPollService


async def main() -> None:
    async with get_session_factory()() as session:
        result = await FlightPollService(session, MockProvider(session)).poll_once()
    print(
        "Checked "
        f"{result.flights_checked} journey flights; recorded {result.snapshots_added} "
        f"snapshots and {result.events_created} disruption events."
    )


if __name__ == "__main__":
    asyncio.run(main())
