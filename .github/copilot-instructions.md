# AeroMind: standing instructions

AeroMind is a flight disruption and journey assistant. I am the owner and want to UNDERSTAND the code. Explain each file in plain language.

## Working rules
- Work in small batches. One commit per task. At the END of each batch STOP, give a report, and wait for my "approved". Never start the next batch yourself.
- Before each batch give a 10-line plan. For any significant architectural decision not already decided, STOP and ask: problem / solution / alternatives / pros-cons / recommendation.
- Report only what you actually ran (build, tests, server). Never claim something works untested. Show real output.
- Report format: What you implemented / Files changed (each file's responsibility) / How it works / Important concepts (interview-relevant) / Testing (actual) / Commits made / Known limitations / Next batch.
- No libraries beyond the stack below without asking. Don't overengineer. Don't touch frontend/ except where a task says so.

## Git rules (every task)
1. Start with `git status` and `git log --oneline`. If there are uncommitted changes you did not make, STOP and tell me.
2. One commit per task, only after tests/lint pass. Message format: "B3: add pytest and ruff".
3. Review `git status` before committing. NEVER commit .env, secrets, .venv, node_modules, __pycache__, build output.
4. Do NOT push, amend, rebase or force-push unless I say so.
5. At the end of each batch show `git log --oneline -n 8` and a clean `git status`.

## Stack
Python 3.12+, uv, FastAPI, Pydantic v2 + pydantic-settings, SQLAlchemy 2.x, Alembic, PostgreSQL, pytest, httpx, ruff. Later: Celery + Redis, WebSockets, Auth0 (OIDC/JWT via JWKS, provider-swappable), Gemini behind an LLMProvider interface. Modular monolith: api -> services -> repositories; domain/ is pure Python with no I/O; providers/, llm/, workers/. Docker only in the last batch. Environment: Windows (WSL2 added in Batch 4 for Redis/Celery).

## Non-negotiable rules
- All datetimes stored UTC and timezone-aware; convert only for display.
- Every data record carries data_source in {MOCK, LIVE, CACHED, UNAVAILABLE}. Never present simulated data as live.
- Flight data only via a FlightDataProvider interface (Mock first); nothing outside providers/ knows which provider.
- Connection Rescue finds POSSIBLE connections from schedules, never "confirmed bookable itineraries". Every related API response and doc says so. Minimum connection times are configurable ASSUMPTIONS (default domestic 45 min, international 90 min).
- Validate all input; correct HTTP status codes; one consistent error shape; secrets only in environment variables; log important events, never secrets or tokens.
- The LLM never invents flight status, availability, prices or airline policies. It only explains a structured facts bundle with reference IDs, and must cite them.