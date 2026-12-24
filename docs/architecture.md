# AeroMind Backend Architecture

AeroMind follows a **modular monolith** architecture under `backend/app/`:

- `api/` — HTTP routers, request/response validation, status codes
- `services/` — Application orchestration and use-case boundaries
- `repositories/` — Database persistence (SQLAlchemy)
- `domain/` — Pure Python business logic (no I/O, no framework imports)
- `providers/` — External/mock flight data adapters behind `FlightDataProvider`
- `llm/` — AI assistant adapters behind `LLMProvider`
- `workers/` — Background polling and notification tasks (Celery, added later)

The backend uses async SQLAlchemy with asyncpg. Set `DATABASE_URL` in the backend
environment to configure the PostgreSQL connection; Alembic migrations use the same setting.
- `models/` — SQLAlchemy ORM models
- `schemas/` — Pydantic v2 contracts
