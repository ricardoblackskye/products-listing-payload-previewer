# 0002 — Offline-first sandbox testing and env-injected local PostgreSQL

- **Date:** 2026-12-09
- **Status:** Accepted

## Context

Automated tests and autonomous agent runs must execute deterministically inside ephemeral sandboxes where outbound internet access is disabled and live Wix API credentials are absent. At the same time, developers need a single cross-platform command to provision local PostgreSQL on both Windows PowerShell and POSIX/Linux hosts without embedding credentials in source control or Docker Compose files.

## Decision

Define a pinned `postgres:16.4-alpine` service with a `pg_isready` healthcheck and persistent `postgres_data` volume in `docker-compose.yml`, requiring `POSTGRES_USER`, `POSTGRES_PASSWORD`, and `POSTGRES_DB` strictly via Compose required-variable syntax (`${VAR:?...}`) with documented non-secret defaults in `.env.example`. Provide a zero-dependency Node ESM bootstrapper (`scripts/setup.mjs`, invoked via `pnpm run setup`) that idempotently copies `.env.example` to `.env`, boots PostgreSQL with `docker compose up -d --wait postgres` unless already reachable or `SKIP_DOCKER=1`, confirms TCP readiness via `scripts/lib/postgres.mjs`, and runs `@salvage/db` `migrate` and `seed`. Enforce offline-by-default testing across all seven workspaces by wiring `scripts/vitest.setup.mjs` into every workspace `vitest.config.ts`, applying `.env`/`.env.example` defaults without overwriting CI-injected variables, validating `WIX_API_BASE_URL` targets loopback, and wrapping `globalThis.fetch` via `scripts/lib/network-guard.mjs` to reject non-loopback requests unless `ALLOW_OUTBOUND_NETWORK=1` is explicitly set.

## Consequences

- `pnpm run build && pnpm run test` runs reliably with zero outbound internet calls and zero hardcoded secrets across local machines, CI, and isolated sandboxes.
- `docker compose up -d --wait postgres` prevents Docker Desktop host-proxy TCP readiness races before PostgreSQL completes `initdb`.
- Future frontend tests adopting `jsdom` or `happy-dom` that issue relative `fetch("/api/...")` calls will need `isLoopbackUrl` extended to resolve relative paths against `globalThis.location`.
