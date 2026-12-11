# 0010 — Remote Supabase TLS/RLS and live Wix Stores REST wire-format alignment

- **Date:** 2026-12-11
- **Status:** Accepted

## Context

Issue #24 connects the Salvage Hub monorepo to two external production-grade integrations: a remote Supabase PostgreSQL database over Supavisor Session Pooler (`:5432`) and the live Wix Stores Catalog REST API (`https://www.wixapis.com`). Simultaneously, the repository must remain strictly offline-safe during automated test runs (ADR-0002), protect public Supabase database tables from unauthenticated PostgREST access (`anon`/`authenticated` roles), and keep `@salvage/wix-mock` faithful to live Wix Stores V1/V3 wire payloads and raw API-key authentication so local and CI test suites validate the exact live contract.

## Decision

Adopt explicit TLS/RLS isolation for Supabase PostgreSQL and dual-wire protocol alignment for Wix Stores REST APIs:

1. **Automatic non-loopback TLS & Supavisor Session Pooler (`packages/db/src/client.ts`):** Export `isLoopbackDatabaseHost` (`127.0.0.1`, `localhost`, `::1`, `[::1]`) and `resolvePoolSslConfig`. Loopback hosts without an explicit `sslmode` omit TLS so local Docker `postgres:16.4-alpine` connects unencrypted. Non-loopback hosts (such as `*.pooler.supabase.com:5432` or `*.supabase.co`) and explicit `sslmode` values (`require`, `verify-ca`, `verify-full`, `prefer`) automatically enable verified TLS (`{ rejectUnauthorized: true }`, overridable via `DATABASE_SSL_REJECT_UNAUTHORIZED=false` or `sslmode=disable`), stripping `sslmode` from the URL passed to `pg` `Pool` so `pg-connection-string` does not override explicit `ssl` options.
2. **Test-isolated `.env.local` precedence (`packages/db/src/client.ts`):** `readDatabaseUrlFromRootEnv` resolves `[".env.local", ".env", ".env.example"]` in normal runtime/CLI execution while restricting Vitest/test execution (`VITEST === "true"` or `NODE_ENV === "test"`) to `[".env", ".env.example"]`, guaranteeing remote `.env.local` Supabase credentials never leak into offline Vitest suites (ADR-0002).
3. **Default-deny Row-Level Security (`packages/db/drizzle/0001_enable_rls.sql`):** Enable PostgreSQL Row-Level Security (`ENABLE ROW LEVEL SECURITY`) on `public.listings` and `public.sync_events` with no permissive `anon`/`authenticated` policies, blocking Supabase PostgREST exposure by default while server-side `pg` connections operating as table owner (`postgres`) continue full CRUD and migrations uninterrupted.
4. **Dual-wire (`canonical` + `wix-rest`) & raw API-key auth alignment (`@salvage/wix-client` and `@salvage/wix-mock`):** Align Wix Catalog V1/V3 HTTP transport to send raw `Authorization: <WIX_API_KEY>` (without a `Bearer ` prefix) alongside `wix-site-id` / `wix-account-id`, and support explicit `wix-rest` wire payloads alongside `canonical` schemas so `@salvage/wix-mock` exercises the live Wix Stores REST contract deterministically offline.

## Consequences

- `apps/dealer-portal`, `apps/storefront`, and `@salvage/db` CLI scripts connect cleanly to both local Docker PostgreSQL and remote Supabase Supavisor Session Poolers without changing schema or query code.
- `vitest` test suites remain strictly isolated from `.env.local` remote credentials and outbound network calls per ADR-0002.
- Supabase Data API (`anon` and `authenticated` roles) is locked down by default on `public.listings` and `public.sync_events` until explicit policies are introduced.
- Live Wix Stores V1/V3 catalog calls and local `@salvage/wix-mock` integration tests share a single verified authentication and wire-format contract.
