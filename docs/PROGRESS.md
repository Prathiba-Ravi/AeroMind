# MVP Progress

Status values: todo / done / blocked.

## Backend
- T01 Cleanup — done
- T02 FlightDataProvider + MockProvider — done
- T03 Authentication — done
- T04 Journeys CRUD — done
- T05 Domain graph search — done
- T06 Connection risk analysis — done
- T07 Connection rescue search — done
- T08 Journey analysis and rescue endpoints — done
- T09 Disruption detection — done
- T10 Disruption events and alerts — done
- T11 Polling and disruption simulation — done
- G1 F1 Per-snapshot event and alert aggregation — done
- G1 F2 Scheduler-free polling dedupe test — done
- G1 F3 Journey analysis notice — done
- G1 F4 Guarded `reset-dev-data` CLI — done (`cd backend && uv run python -m scripts.reset_dev_data`; add `--yes` to skip the database-name prompt)
- G1 F5 Move Copilot instructions to `.github/` — done
- T12 LLM provider — done
- T13 FactsBundle and grounded answers — done
- T14 Assistant endpoint and history — done
- T15 WebSockets — done
- T16 Security pass — done
- G2 API error envelopes — done
- G2 Assistant per-user rate limit — done (5 requests per 60 seconds per process)
- G2 Assistant bookability notices — done
- G2 Airport search endpoint (`GET /airports`) — done

## Frontend
- T17 App shell, routing, API client, auth, and data-source indicators — done
- T18 Flight Explorer and Flight Detail — done
- T19 Journeys — done (list, create/edit, ordered flight selection, route preview, and journey detail with connection analysis)
- T20 Connection Rescue UI — done (ranked options, arrival comparison, route overlay, and bookability notice)
- T21 Alerts and WebSockets — done (read/unread inbox, live updates with REST fallback, toast, and development simulation)
- Live flight lookup — done (authenticated AeroDataBox lookups, five-minute memory cache, isolated from simulated journey data)
- T22 Assistant panel - done (journey history, suggested prompts, grounded citations, notice, and 429/503 handling)
- T23 Dashboard - done (next journey, active disruptions, route map, and recent updates with source and freshness)
- T24 Frontend tests, build, and lint - done (19 Vitest tests; production build and TypeScript checks pass; no standalone lint command is configured)
- T25 Responsive and accessibility pass - done (responsive dashboard checks at 375, 768, and 1280px; compact mobile status and navigation; skip link, named landmarks, focus-visible controls)

## Final
- T26 Docker setup - done (Postgres, API migrations and health check, and Nginx frontend; Docker CLI unavailable here, so container build/run not verified)
- T27 README and architecture documentation - done (setup, data boundaries, routes, security, Docker, checks, and current architecture documented)
