# AeroMind

Flight disruption and journey assistant (modular monolith backend + React frontend).

## Repository Layout

- `backend/` — FastAPI + Python 3.13 (`uv`) modular monolith API
- `frontend/` — React + TypeScript + Vite + Tailwind CSS v4 public homepage (paused during backend batches)
- `docs/` — Architecture and design notes

## Status

Currently in **Batch 1 (Phase 2)** backend scaffolding. Setup and run instructions will expand as database, auth, and worker batches are completed.

## Authentication

The backend defaults to `AUTH_MODE=dev` outside production. In this mode, all requests use
the fixed `dev-test-user`, which is logged at startup. The application refuses to start if
development authentication is selected with `ENVIRONMENT=production`.

To use Auth0 OIDC:

1. Create an Auth0 tenant and a **Regular Web Application** in the Auth0 dashboard.
2. Under **Applications → APIs**, create an API and choose an identifier for its audience.
   Keep the signing algorithm set to **RS256**.
3. Use the tenant's exact issuer URL, including its trailing slash, for `OIDC_ISSUER`
   (for example, `https://YOUR_TENANT_DOMAIN/`).
4. Set `OIDC_JWKS_URL` to `https://YOUR_TENANT_DOMAIN/.well-known/jwks.json` and set
   `OIDC_AUDIENCE` to the API identifier from step 2.
5. Set `AUTH_MODE=oidc` in the backend environment and restart the API. Startup requires all
   three OIDC settings and rejects a non-HTTPS JWKS URL.
6. Have the client request an **access token for that API audience** and send it as
   `Authorization: Bearer <access-token>`. Do not send an ID token. The backend validates the
   RS256 signature, expiry, issuer, and audience, then maps the token's `sub` claim to a user.

The backend does not need an Auth0 client secret to validate access tokens. Never commit
tenant secrets or credentials.
