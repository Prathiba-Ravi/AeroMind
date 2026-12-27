# AeroMind

AeroMind is a portfolio project for flight disruption awareness and connection rescue. It helps a traveller inspect a multi-leg journey, understand a threatened connection, and compare possible schedule alternatives.

**Sample data. Not real flights.** Journeys, alerts, rescue options, and the flight explorer use a seeded simulated schedule. The separate Live Flight Lookup can query AeroDataBox on demand when a backend key is configured. Live results are not saved and are not sent to the assistant. Nothing in this project confirms that an itinerary can be booked.

## Stack

- `backend/`: Python 3.13, FastAPI, SQLAlchemy async, Alembic, PostgreSQL, pytest, Ruff, and `uv`.
- `frontend/`: React 19, TypeScript, Vite, Tailwind CSS v4, Motion, TanStack Query, and React Leaflet.
- `compose.yaml`: local PostgreSQL, API, migrations, and static frontend containers.

## Run locally on Windows

Requirements: Python 3.13, Node.js 20.19 or newer, `uv`, and PostgreSQL. Docker Desktop is an alternative for PostgreSQL and the app containers.

1. Create the backend environment file and set `DATABASE_URL` to your local PostgreSQL database. The example is `backend/.env.example`; copy it to `backend/.env` and replace the placeholder database password. Keep `.env` files private.

   ```powershell
   Copy-Item backend/.env.example backend/.env
   ```

2. Install backend dependencies and create the database schema:

   ```powershell
   cd backend
   uv sync
   uv run alembic upgrade head
   uv run python -m scripts.seed_mock_data
   ```

3. In the `backend` directory, start the API:

   ```powershell
   uv run uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
   ```

4. In another terminal, start the frontend:

   ```powershell
   cd frontend
   npm ci
   npm run dev
   ```

Open `http://localhost:5173`. The frontend defaults to `http://localhost:8000` for API and alert WebSocket traffic. Set `VITE_API_BASE_URL` at frontend build time to use another API address.

The default `AUTH_MODE=dev` uses one fixed development identity, so it is suitable only for local development. The API refuses to start with dev auth in a production environment.

## Docker Compose

Copy `backend/.env.example` to `backend/.env`, then run from the repository root:

```powershell
docker compose up --build
```

The API container applies Alembic migrations on startup. Seed the simulated schedule once:

```powershell
docker compose exec api python -m scripts.seed_mock_data
```

Open `http://localhost:5173`; the API is at `http://localhost:8000`. PostgreSQL data is kept in the `postgres_data` volume. The Compose password default is for local development only; set `POSTGRES_PASSWORD` in the shell or root Compose environment for a different value. Docker builds and startup have not been verified on this development machine because Docker is not installed here.

## Live flight lookup

The Live Lookup page sends one request only when Search is clicked. To enable it, set `AERODATABOX_API_KEY` in `backend/.env` and restart the API. The key stays on the server. The page shows each matching flight, whether the response was LIVE or CACHED, its fetch time, and a link to AeroDataBox. Results are held in a five-minute in-memory cache and are not stored in PostgreSQL. Provider data may be delayed or incomplete; missing values are shown as unavailable. No live lookup data goes to the AI assistant.

## Assistant configuration

The assistant is optional. Set `GEMINI_API_KEY` in `backend/.env` to enable Gemini requests. Without the key, the API responds with a service-unavailable error that the UI explains. The assistant receives a structured facts bundle for the selected journey; it does not receive Live Lookup results. Answers cite references from that bundle, and invalid citations are rejected.

## Authentication with OIDC

For Auth0 or a compatible OIDC provider, set `AUTH_MODE=oidc`, `OIDC_ISSUER`, `OIDC_AUDIENCE`, and `OIDC_JWKS_URL` in `backend/.env`. The issuer and JWKS URL must use HTTPS. The client must send an access token for the configured audience as `Authorization: Bearer <token>`. The API verifies the RS256 signature, expiry, issuer, and audience. Do not put provider secrets in the frontend.

## Main API routes

| Route | Purpose |
| --- | --- |
| `GET /health`, `GET /health/db` | API and database health |
| `GET /airports` | Airport lookup for flight and journey forms |
| `GET /flights`, `GET /flights/{id}` | Simulated schedule and flight detail |
| `POST /live/flights/lookup` | Authenticated AeroDataBox lookup |
| `GET/POST /journeys`, `GET/PUT/DELETE /journeys/{id}` | Owned journey management |
| `GET /journeys/{id}/analysis`, `POST /journeys/{id}/rescue` | Connection analysis and possible alternatives |
| `GET /alerts`, `PATCH /alerts/{id}/read` | Alert inbox |
| `POST /assistant`, `GET /assistant/history` | Grounded journey assistant |
| `WS /ws/alerts` | Authenticated alert notifications |
| `POST /dev/simulate-disruption` | Development-only simulated delay |

Rescue choices are possible schedule alternatives, not confirmed bookable itineraries. The app does not show prices or seat availability.

## Checks

Run backend commands from `backend/`:

```powershell
uv run pytest -q
uv run ruff check .
```

Run frontend commands from `frontend/`:

```powershell
npm test
npm run build
```

Database-backed backend tests use `TEST_DATABASE_URL` when configured; otherwise those tests report skips. Frontend tests mock fetch and do not make provider calls. The frontend build includes TypeScript checks. No standalone lint script is configured.

## Project notes

See [docs/architecture.md](docs/architecture.md) for module boundaries and data flows, and [docs/PROGRESS.md](docs/PROGRESS.md) for the task checklist.
