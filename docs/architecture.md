# AeroMind architecture

AeroMind is a modular monolith: one FastAPI process owns the HTTP API, scheduled mock polling, and the in-process WebSocket connection manager. The React app is a separately built static frontend. PostgreSQL is the durable store for simulated flights and user journey data.

## Backend boundaries

`backend/app/` is organized by responsibility:

- `api/` validates HTTP and WebSocket inputs, calls application services, and defines response contracts.
- `services/` coordinates use cases such as journeys, analysis, rescue, polling, alerts, assistant facts, and live lookup.
- `repositories/` contains SQLAlchemy query and persistence code for flights, journeys, disruptions, and alerts.
- `domain/` contains framework-independent graph search, connection risk, rescue ranking, snapshot comparison, and detection logic.
- `providers/` contains the simulated schedule provider and the AeroDataBox HTTP provider.
- `llm/` defines the LLM provider boundary and answer grounding/citation checks.
- `auth/`, `core/`, `db/`, `models/`, and `schemas/` hold identity, shared API configuration, database setup, ORM models, and Pydantic contracts.
- `workers/` is currently an empty extension point. Polling runs as a cancellable asyncio task inside the API process; there is no Celery or Redis worker.

For the normal journey workflow the call path is `api -> service -> repository`, with flight access through `FlightDataProvider`. Domain modules do not import FastAPI or perform database/network I/O. `MockProvider` reads the simulated schedule in PostgreSQL. The separate live lookup route calls `AeroDataBoxProvider` through `LiveFlightLookupService` and does not persist responses.

## Frontend

`frontend/src/` contains the app shell and route table, lazy-loaded application pages, reusable UI and map components, auth context, TanStack Query hooks, the API client, display utilities, and Vitest tests. Journey, rescue, alert, assistant, and dashboard pages use the simulated backend data. `/app/live` is a separate on-demand lookup surface. The assistant receives only its journey facts bundle, never live lookup results.

The production frontend is a static Vite build served by Nginx. Nginx falls back to `index.html` for client routes. The API URL is compiled into the frontend through `VITE_API_BASE_URL` and defaults to `http://localhost:8000`.

## Data and time

PostgreSQL stores airport and airline references, simulated flights, journey segments, flight snapshots, disruption events, alerts, and assistant history. Alembic owns schema changes. Flight journey workflows use the seeded fictional schedule and preserve snapshot history; a poll appends changed snapshots, then deduplicates disruption event and alert creation.

Persisted timestamps are UTC instants. Airport records carry IANA timezone names; the UI formats schedule times in the relevant airport timezone and can show UTC. Connection minimum times are configurable assumptions (45 minutes domestic and 90 international by default), not airport-specific guarantees.

Every flight record includes a data source. `MOCK` identifies simulated schedule data. Live lookup responses are labelled `LIVE` when fetched and `CACHED` when served from the five-minute process-local cache. No live response is written to PostgreSQL. A provider response can contain multiple matching legs or missing fields; the UI renders all returned legs and does not fill missing values with guesses.

## Authentication and ownership

`AUTH_MODE=dev` supplies a fixed local development identity. Startup refuses this mode when `ENVIRONMENT=production`. In `oidc` mode, the backend validates RS256 JWTs using cached HTTPS JWKS and checks expiry, issuer, and audience. The JWT subject maps to a persisted user. Journey repository and service operations scope reads and writes to that user; an attempt to inspect another user's journey returns not found.

The frontend starts Auth0 Universal Login with Authorization Code plus PKCE and no browser client secret. `/signup` requests Auth0's sign-up screen; `/auth/callback` verifies the saved OAuth state, exchanges the authorization code with its one-use verifier, and stores the access token for API requests. A guest is redirected to `/login` before opening `/app`. The prototype clears the local token on sign-out but does not implement refresh-token rotation or provider logout.

## Connection analysis and rescue

The graph and rescue logic are pure Python. Journey analysis derives connection buffers from estimated times when present, otherwise scheduled times, and assigns `SAFE`, `TIGHT`, `AT_RISK`, or `MISSED`. Rescue searches the available simulated schedule for time-feasible alternatives, excludes cancelled flights, and ranks by arrival, stops, and time-data completeness. Results carry the notice that alternatives are possible and are not confirmed bookable. There are no prices or seat claims.

## Alerts and polling

The in-process poll loop is controlled by `POLL_INTERVAL_SECONDS` (60 seconds by default; zero disables it). It checks flights used by saved journeys through `MockProvider`. The development-only simulation route changes a mock flight state; polling then creates a snapshot and detection event. Snapshot comparison groups changed fields into one event and deduplicates one alert per affected user for that event.

`/ws/alerts` accepts a first-message authentication token, then sends that user's alert events and supports ping/pong. The connection manager and assistant rate limiter are process-local. Running multiple API replicas would require shared pub/sub and rate-limit storage for consistent cross-process behavior.

## Assistant grounding

The assistant service creates a size-limited facts bundle from the owned journey's flight states, connection analysis, and relevant alerts. The Gemini adapter is behind the LLM provider interface. `GEMINI_API_KEY` is optional at startup; requests return 503 if it is missing. Responses are checked so citations must reference IDs from the current bundle; ungrounded answers are rejected. Assistant requests are rate limited to five per user per 60-second process-local window. History is persisted by user and optional journey. Live lookup data is deliberately outside this flow.

## Live lookup

`POST /live/flights/lookup` requires an authenticated user and a valid flight number plus departure airport local date. It calls AeroDataBox only after an explicit UI submission. The `AERODATABOX_API_KEY` is read only by the backend, and the provider request does not log it. A small in-memory cache uses a five-minute TTL. Missing-key, not-found, quota, and timeout conditions map to clear API errors. The UI displays the provider link, LIVE/CACHED state, fetch time, and a delayed/incomplete-data notice. A process restart clears the cache.

## Errors, limits, and local deployment

API errors use an `error` object with `code`, `message`, and `details`. Request validation avoids returning submitted secret values; unexpected errors do not expose exception text. Live lookup and assistant endpoints have rate limits. The app includes security headers and input limits configured in the backend.

`compose.yaml` starts PostgreSQL, an API image that runs Alembic migrations before Uvicorn, and the static Nginx frontend. The database volume is persistent. The dev auth defaults mean Compose is intended for local evaluation, not public deployment. Docker was not available in the development environment when these files were added, so container builds and startup still need a local Docker run.

## Checks and tests

Backend tests are under `backend/tests/` and cover domain algorithms, API contracts, ownership, auth, alert deduplication, polling, provider behavior, and WebSockets. Database-backed cases use `TEST_DATABASE_URL` and skip when it is absent. Frontend Vitest tests cover API normalization/errors and time, journey, assistant citation, live lookup, and dashboard selectors. `npm run build` runs TypeScript project checks followed by Vite. There is currently no standalone frontend lint script.
