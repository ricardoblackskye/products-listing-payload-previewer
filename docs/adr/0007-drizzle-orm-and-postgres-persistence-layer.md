# 0007 — Drizzle ORM + pg persistence layer with versioned SQL migrations

- **Date:** 2026-12-10
- **Status:** Accepted

## Context

Issue #6 requires a PostgreSQL persistence layer in `packages/db` supporting `listings` and `sync_events`, versioned idempotent migrations, typed repository functions, and deterministic seed fixtures. The repository must also run cleanly inside offline ephemeral sandboxes (ADR-0002) and GitHub Actions CI where `pnpm run setup` invokes `pnpm --filter @salvage/db migrate` and `seed` prior to `pnpm run build`.

## Decision

Adopt Drizzle ORM (`drizzle-orm` + `drizzle-kit`) over `pg` (`node-postgres`) in `packages/db` instead of Prisma. Define PostgreSQL enums and tables (`listings` with unique `sku`, `sync_events` with cascade foreign key and `(listing_id, created_at)` index) in `packages/db/src/schema.ts`, check in versioned SQL migrations under `packages/db/drizzle/`, and apply them programmatically via Drizzle's `migrate()` (`packages/db/src/migrate.ts`). Map all repository rows through `@salvage/types` schemas (`ListingSchema`, `SyncEventSchema`), enforce explicit `ALLOWED_SYNC_TRANSITIONS`, and translate PostgreSQL `23505` violations into `DuplicateSkuError`. Configure `packages/db/package.json` `migrate` and `seed` scripts to run `pnpm --filter @salvage/db... build` before invoking compiled `dist/migrate-cli.js` and `dist/seed-cli.js` so clean-checkout bootstrapping works without a separate pre-build step. Standard `pg` pooling with `DATABASE_URL` injection also allows targeting remote Supabase PostgreSQL seamlessly when configured, while local development and CI remain on pinned `postgres:16.4-alpine` per ADR-0002.

## Consequences

- Zero native query-engine binary downloads are required during install or build, keeping Windows local development, Linux CI, and air-gapped sandboxes deterministic.
- Standard `pg` + `DATABASE_URL` injection supports remote Supabase PostgreSQL deployments without schema or query changes, while local dev and CI continue using pinned `postgres:16.4-alpine` per ADR-0002.
- Migrations and seed fixtures (`SEED_LISTINGS`, `SEED_SYNC_EVENTS`) are strictly idempotent and verified automatically by PostgreSQL integration tests in `packages/db/src/db.integration.test.ts`.
- Schema changes require running `pnpm --filter @salvage/db db:generate` to emit a new SQL migration under `packages/db/drizzle/` and formatting generated metadata JSON with Prettier.
