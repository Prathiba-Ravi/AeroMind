# AeroMind Backend Architecture

AeroMind follows a **modular monolith** architecture under `backend/app/`:

- `api/` — HTTP routers, request/response validation, status codes
- `auth/` — fixed development identity and OIDC JWT validation behind an `Authenticator` protocol
- `services/` — Application orchestration and use-case boundaries
- `repositories/` — Database persistence (SQLAlchemy)
- `domain/` — Pure Python business logic (no I/O, no framework imports)
- `providers/` — External/mock flight data adapters behind `FlightDataProvider`
- `llm/` — AI assistant adapters behind `LLMProvider`
- `workers/` — Background polling and notification tasks (Celery, added later)

The backend uses async SQLAlchemy with asyncpg. Set `DATABASE_URL` in the backend
environment to configure the PostgreSQL connection; Alembic migrations use the same setting.
PostgreSQL URLs without an async driver, including `postgresql+psycopg`, are normalized to
`postgresql+asyncpg` because the API and migrations use async SQLAlchemy.

The persistence models represent users, airports, airlines, flights, journeys, disruptions,
alerts, connection analysis, rescue options, and chat messages. A journey contains ordered
flight segments; each flight links to its airline and origin/destination airports and keeps
an append-only history of snapshots. Disruption events can produce alerts, and a connection
analysis links two journey segments to suggested rescue options.

Airport timezones use IANA names. Connection risk is categorized as `SAFE`, `TIGHT`,
`AT_RISK`, or `MISSED`; chat fact references are stored as a JSON list. To create or refresh
the fictional sample schedule, run `uv run python -m scripts.seed_mock_data` from `backend/`.
The optional `--start-date YYYY-MM-DD` selects the UTC start date; it defaults to tomorrow.

Flight reads go through the `FlightDataProvider` interface. The current `MockProvider` reads
the seeded PostgreSQL records. `GET /flights` filters by optional origin, destination, and
UTC departure date; `GET /flights/{id}` includes append-only snapshot history. Flight reads
include their `data_source` and the newest snapshot's `fetched_at` timestamp.
- `models/` — SQLAlchemy ORM models
- `schemas/` — Pydantic v2 contracts

Authentication defaults to the fixed `dev-test-user` in non-production environments. OIDC
mode validates RS256 signatures against cached HTTPS JWKS keys and checks token expiry,
issuer, and audience before mapping `sub` to a persisted user.
Journey CRUD is scoped by the authenticated user ID. Segments keep request order and are
validated for matching transfer airports and non-overlapping scheduled times; attempts to
access another user's journey return 404.
The pure `domain/graph.py` module implements non-negative weighted shortest paths with
handwritten Dijkstra; its tests compare distances with NetworkX, which is test-only.
Connection risk analysis uses UTC instants and prefers estimates over schedules. Domestic and
international minimum connection times default to 45 and 90 minutes, and the 30-minute tight
window is configurable; these values are labelled assumptions. A connection is international
when either flight crosses a country border.
The pure `domain/rescue.py` module searches time-feasible itineraries, excludes cancelled
flights, uses estimated times when available, and ranks options by arrival time, stops, and
time-data completeness. Results explicitly state that they may not be bookable.
Authenticated journey analysis reports each connection's UTC buffer, assumed MCT, and risk.
Journey rescue searches the available flight schedule for alternatives to missed or at-risk
connections and returns flight-data completeness and the non-bookable notice with each option.
The pure `domain/detection.py` module compares consecutive snapshot states and reports status
changes, cancellations, and configurable departure-delay or arrival-estimate shifts of at least
15 minutes; smaller changes are ignored.
Detected changes from one flight snapshot are combined into one uniquely keyed disruption
event, and create one alert per affected user even when they have multiple journeys containing
the flight. The event and alert summaries list the detected change types. `GET /alerts` and
`PATCH /alerts/{id}/read` provide the authenticated alert inbox.
The independent poll service checks flights in saved journeys, hashes provider snapshots, and
only appends changed content before running detection. It runs in-process every
`POLL_INTERVAL_SECONDS` (default 60; zero disables it) and once via
`uv run python -m scripts.poll_flights`. Non-production environments expose the authenticated
`POST /dev/simulate-disruption` endpoint to create a deterministic 30-minute mock delay; the
poller records its snapshot and resulting events.

The LLM adapter uses Google's `generateContent` REST API and the configurable
`GEMINI_MODEL` (default `gemini-3.8-flash`, verified as stable in the official model
documentation on 2026-12-27). `GEMINI_API_KEY` is optional at startup; assistant requests
return HTTP 503 when it is missing. Google's published free-tier rate limits are project-,
model-, and tier-dependent, so check the active AI Studio limits. Google's terms state that
unpaid-tier prompts and responses may be used to improve products and reviewed by humans;
do not submit sensitive, confidential, or personal information on that tier.
`FactsBundleService` assembles provider-backed flight state, computed connection analysis,
and journey alerts under stable reference IDs. The grounded prompt requires citations to
those IDs and instructs the model to state when the bundle lacks evidence.
`POST /assistant` accepts a question with an optional owned journey ID, persists the user
and assistant messages, and returns only bundle references explicitly cited by the model.
`GET /assistant/history` returns the authenticated user's recent messages, optionally scoped
to a journey; both routes enforce user ownership.
Assistant requests are capped at 4,000 characters and 100 KB of serialized facts; generated
responses are limited to 1,024 tokens and 2 MB. Responses with unknown or missing citations
are rejected rather than returned as grounded answers.
Assistant requests are limited to five per authenticated user per 60-second sliding window.
The in-memory limiter is per API process; multi-process deployments need a shared rate-limit
backend for a global quota.
Assistant answers and assistant-role history items include a server-generated notice that
travel options are informational possibilities, not confirmed bookable.
API errors use a consistent `error` envelope containing `code`, `message`, and `details`.
Request-validation details include error codes only, and unexpected errors never return their
exception text.
`/ws/alerts` authenticates on the first WebSocket message, then sends per-user
`alert.created` events and supports ping/pong. The in-memory connection manager is for a
single API process; multi-process deployments need a shared pub/sub broker.
