# Issue #24 — Remote Supabase Database & Live Wix Stores Integration Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Enable `apps/dealer-portal` (port `3003`) and `apps/storefront` (port `3002`) to connect cleanly to the remote test Supabase PostgreSQL database (`Products Listing Admin Backend`, ref `dbwwcczimayypixgkrzr`, `eu-west-2`) over TLS with Row Level Security enabled, and sync antique listings against a live Wix Stores backend (`https://www.wixapis.com`) using live Wix API Key auth and REST V1/V3 wire formats—while keeping CI and Vitest 100% offline-safe against local Docker PostgreSQL and `@salvage/wix-mock` (ADR-0002).

**Architecture:** Preserve zero-breaking-change compatibility across all existing packages and tests by: (1) adding automatic non-loopback TLS configuration, `.env.local` non-test precedence, and a versioned RLS Drizzle migration (`0001_enable_rls.sql`) in `packages/db`; (2) adding `authScheme` (`auto` | `api-key` | `bearer`) and `wireFormat` (`auto` | `canonical` | `wix-rest`) support in `packages/wix-client` plus lockstep live-Wix route parity in `packages/wix-mock` (`GET /stores/v3/provision/version`, `POST /stores/v3/products-with-inventory`, `POST /stores/v3/products/query`, `PATCH /stores/v3/products/:id`, `POST /stores/v1/products/query`, `PATCH /stores/v2/inventoryItems/product/:productId`); (3) loading monorepo root `.env.local` (non-test only) in `apps/dealer-portal` runtime so both Next.js apps run seamlessly against Supabase + live Wix without per-terminal env exports; and (4) documenting these decisions in **ADR-0010** with drift-guard enforcement.

**Tech Stack:** TypeScript 5.9, Drizzle ORM (`pg`), Supabase PostgreSQL 17 (Supavisor Session Pooler + RLS), Node 22 native `fetch`, Next.js 15 App Router, Vitest 4, ESLint 9, Prettier.

---

## Scope & Guardrails

- **In Scope:**
  - `packages/db/src/client.ts` (non-loopback TLS config + non-test `.env.local` precedence) + `packages/db/src/client.test.ts`
  - `packages/db/drizzle/0001_enable_rls.sql` + `packages/db/drizzle/meta/_journal.json` (idempotent RLS migration for `public.listings` & `public.sync_events`) + RLS verification in `packages/db/src/db.integration.test.ts`
  - `packages/wix-client/src/client.ts`, `packages/wix-client/src/mappers.ts`, `packages/wix-client/src/index.ts` (`authScheme`, `wireFormat`, live `wix-rest` V3/V1 payloads & routes) + unit/integration tests
  - `packages/wix-mock/src/store.ts`, `packages/wix-mock/src/router.ts`, `packages/wix-mock/src/server.integration.test.ts` (lockstep live `wix-rest` route & payload support alongside canonical routes)
  - `apps/dealer-portal/src/lib/runtime.ts` (non-test root `.env.local` → `.env` loading for `WIX_*` vars) + `.env.example` (commented Supabase & live Wix templates)
  - **ADR-0010** (`docs/adr/0010-supabase-tls-rls-and-live-wix-rest-wire-format.md`), `docs/adr/README.md`, `scripts/lib/adr-drift.mjs`, `scripts/__tests__/adr-drift.test.ts`
  - Optional live smoke verification against `Products Listing Admin Backend` (`dbwwcczimayypixgkrzr`) and the test Wix site once maintainer populates gitignored `.env.local`
- **Out of Scope:**
  - Committing any real Supabase passwords or Wix API keys (strictly gitignored `.env.local` only)
  - Modifying existing `public.generated-images` table in Supabase
  - Playwright E2E suite & `README.md` runbook (Issue #12)
  - Changes to `README.md` (preserve unstaged local user edit)
- **ADR & Offline Safety:**
  - `.env.local` is NEVER read when `process.env.VITEST === "true"` or `process.env.NODE_ENV === "test"`, ensuring automated tests always stay isolated on local Docker PostgreSQL (`127.0.0.1:5432`) and `@salvage/wix-mock` (`127.0.0.1:4010`).
  - Adds **ADR-0010** and `[ADR-0010]` drift checks (`pnpm run check:adr` passes 10/10).

---

## File Map

| File                                                                   | Responsibility                                                                                                               |
| ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `packages/db/src/client.ts`                                            | Non-loopback TLS auto-configuration, `isLoopbackHost`, non-test `.env.local` lookup                                          |
| `packages/db/src/client.test.ts`                                       | Unit tests for loopback vs Supabase TLS config and `.env.local` test-mode isolation                                          |
| `packages/db/drizzle/0001_enable_rls.sql` & `meta/_journal.json`       | Versioned Drizzle migration enabling RLS on `public.listings` & `public.sync_events`                                         |
| `packages/db/src/db.integration.test.ts`                               | Assert `relrowsecurity = true` on `listings` and `sync_events` after migrations                                              |
| `packages/wix-mock/src/store.ts` & `router.ts`                         | Add lockstep live Wix REST routes (`provision/version`, `products-with-inventory`, `query`, `v2/inventoryItems/product/:id`) |
| `packages/wix-client/src/mappers.ts` & `client.ts`                     | Add `authScheme` (`api-key`/`bearer`/`auto`) & `wireFormat` (`wix-rest`/`canonical`/`auto`)                                  |
| `packages/wix-client/src/client.integration.test.ts`                   | Add `wix-rest` live-format V3/V1 + raw API-key integration tests against `wix-mock`                                          |
| `apps/dealer-portal/src/lib/runtime.ts`                                | Non-test root `.env.local` → `.env` fallback for `WIX_*` config in Next.js runtime                                           |
| `.env.example`                                                         | Document commented Supabase Session Pooler & live Wix REST env templates                                                     |
| `docs/adr/0010-supabase-tls-rls-and-live-wix-rest-wire-format.md`      | ADR-0010 documenting Supabase TLS/RLS and dual-wire Wix client/mock parity                                                   |
| `docs/adr/README.md`, `scripts/lib/adr-drift.mjs`, `adr-drift.test.ts` | Register and enforce `[ADR-0010]` invariants in automated drift guard                                                        |

---

## Task 1: Supabase TLS Support, RLS Migration, & ADR-0010 (`packages/db`)

**Files:**

- Modify: `packages/db/src/client.ts`
- Create: `packages/db/src/client.test.ts`
- Create: `packages/db/drizzle/0001_enable_rls.sql`
- Modify: `packages/db/drizzle/meta/_journal.json`
- Modify: `packages/db/src/db.integration.test.ts`
- Create: `docs/adr/0010-supabase-tls-rls-and-live-wix-rest-wire-format.md`
- Modify: `docs/adr/README.md`
- Modify: `scripts/lib/adr-drift.mjs`
- Modify: `scripts/__tests__/adr-drift.test.ts`

### Specification

1. **`packages/db/src/client.ts`:**
   - Export pure helpers for unit testing:
     - `export function isLoopbackDatabaseHost(hostname: string): boolean`: returns `true` for `127.0.0.1`, `localhost`, `::1`, `[::1]` (case-insensitive).
     - `export function resolvePoolSslConfig(connectionString: string, env?: Record<string, string | undefined>): false | { readonly rejectUnauthorized: boolean } | undefined`:
       - Parses `connectionString` via `new URL(...)`.
       - Reads `sslmode = parsed.searchParams.get("sslmode")?.toLowerCase()`.
       - If `sslmode === "disable"` → returns `false`.
       - If `isLoopbackDatabaseHost(parsed.hostname)` and `!sslmode` → returns `undefined` (no SSL for local Docker Postgres).
       - Otherwise (non-loopback host like `*.supabase.co` / `*.pooler.supabase.com`, or explicit `sslmode=require|verify-ca|verify-full|prefer`): returns `{ rejectUnauthorized: env?.DATABASE_SSL_REJECT_UNAUTHORIZED !== "false" }`.
   - Update `readDatabaseUrlFromRootEnv(env = process.env)`:
     - When `env.VITEST === "true"` or `env.NODE_ENV === "test"`, ONLY checks `[".env", ".env.example"]` (so `.env.local` remote Supabase URLs NEVER leak into Vitest!).
     - Otherwise (dev servers, `db:migrate`, `db:seed`), checks `[".env.local", ".env", ".env.example"]` in order.
   - Update `createDbClient(connectionString?: string)` to resolve `url = resolveDatabaseUrl(connectionString)`, compute `ssl = resolvePoolSslConfig(url, process.env)`, and pass `...(ssl !== undefined ? { ssl } : {})` to `new Pool({ connectionString: url, ... })`.

2. **Drizzle RLS Migration (`packages/db/drizzle/0001_enable_rls.sql` & `meta/_journal.json`):**
   - `packages/db/drizzle/0001_enable_rls.sql`:

     ```sql
     ALTER TABLE "public"."listings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
     ALTER TABLE "public"."sync_events" ENABLE ROW LEVEL SECURITY;
     ```

   - `packages/db/drizzle/meta/_journal.json`: append entry `idx: 1`, `version: "7"`, `when: 1797000000000`, `tag: "0001_enable_rls"`, `breakpoints: true`.
   - In `packages/db/src/db.integration.test.ts`, add a test querying `pg_class` (`SELECT relname, relrowsecurity FROM pg_class WHERE relname IN ('listings', 'sync_events')`) confirming `relrowsecurity === true` for both tables after `runMigrations()`.

3. **Unit Tests (`packages/db/src/client.test.ts`):**
   - Verify `isLoopbackDatabaseHost` for `127.0.0.1`, `localhost`, `::1`, `aws-0-eu-west-2.pooler.supabase.com`, `db.example.supabase.co`.
   - Verify `resolvePoolSslConfig` returns `undefined` for loopback Postgres without `sslmode`, `{ rejectUnauthorized: true }` for Supabase pooler/direct URIs, `{ rejectUnauthorized: false }` when `DATABASE_SSL_REJECT_UNAUTHORIZED="false"`, and `false` when `sslmode=disable`.

4. **ADR-0010 & Drift Guard:**
   - Create `docs/adr/0010-supabase-tls-rls-and-live-wix-rest-wire-format.md` (`# 0010 — Remote Supabase TLS/RLS and live Wix Stores REST wire-format alignment`, Date `2026-12-11`, Status `Accepted`, sections `Context`, `Decision`, `Consequences`).
   - Register row `0010` in `docs/adr/README.md` (updating `ADR-0001` through `ADR-0010`).
   - Add `[ADR-0010]` check in `scripts/lib/adr-drift.mjs` verifying `packages/db/drizzle/0001_enable_rls.sql` enables RLS on `listings` and `sync_events`, and `packages/db/src/client.ts` exports `resolvePoolSslConfig`.
   - Update `scripts/__tests__/adr-drift.test.ts` (`adrCount >= 10`, `checksRun === 10`).

### Verification Steps

- [ ] Format all modified/created Task 1 text files with Prettier.
- [ ] Run `pnpm run check:adr`, `pnpm --filter @salvage/db build`, `typecheck`, `lint`, `test`, and `pnpm run test:infra` — confirm all exit `0`.
- [ ] Commit Task 1 files (`feat(db): add Supabase TLS config, RLS migration, and ADR-0010 (#24)`).

---

## Task 2: Live Wix Stores REST Wire-Format & Raw API-Key Auth (`packages/wix-mock`, `packages/wix-client`)

**Files:**

- Modify: `packages/wix-mock/src/store.ts`
- Modify: `packages/wix-mock/src/router.ts`
- Modify: `packages/wix-mock/src/server.integration.test.ts`
- Modify: `packages/wix-client/src/mappers.ts`
- Modify: `packages/wix-client/src/client.ts`
- Modify: `packages/wix-client/src/mappers.test.ts`
- Modify: `packages/wix-client/src/client.integration.test.ts`

### Specification

1. **Lockstep Live Wix Routes in `packages/wix-mock`:**
   - Keep ALL existing canonical mock endpoints intact (zero regressions for existing tests!).
   - Add live `https://www.wixapis.com`-compatible routes to `packages/wix-mock/src/router.ts` (and helper lookups in `store.ts`):
     - `GET /stores/v3/provision/version` → returns `{ catalogVersion: "V3_CATALOG" | "V1_CATALOG" }` (valid in both V1 and V3 modes, same auth & 429 throttle semantics as `/stores/v1/catalog/version`).
     - **Live V3 (`mode === "V3"`, else `403 CATALOG_VERSION_MISMATCH`):**
       - `POST /stores/v3/products-with-inventory` (hyphenated!): accepts live Wix V3 product payload `{ product: { name, productType: "PHYSICAL", slug?, description?, visible?, variantsInfo: { variants: [{ sku, price: { actualPrice: { amount } }, inventoryItem?: { trackQuantity?, quantity?, inStock? } }] }, media?: { itemsInfo?: { items: [{ url, altText? }] } } } }`, upserts in store keyed by SKU/handle, and returns `201`/`200` with live V3 response `{ product: { id, name, slug, visible, variantsInfo: { variants: [{ id, sku, price: { actualPrice: { amount } }, inventoryItem: { id, productId, trackQuantity, quantity, inStock } }] } } }`.
       - `POST /stores/v3/products/query`: accepts `{ query?: { filter?: Record<string, unknown> } }`, filters stored V3 products by `slug` or `variantsInfo.variants.sku`, returns `200 { products: [...] }`.
       - `PATCH /stores/v3/products/:productId`: updates stored V3 product + inventory by ID, returns `200 { product: ... }` or `404`.
     - **Live V1 (`mode === "V1"`, else `403 CATALOG_VERSION_MISMATCH`):**
       - `POST /stores/v1/products/query`: accepts `{ query?: { filter?: string | Record<string, unknown> } }`, parses JSON-stringified or object `{ sku }` filter, returns `200 { products: [...] }`.
       - `PATCH /stores/v2/inventoryItems/product/:productId`: delegates to `store.updateV1Inventory(productId, ...)` (identical to `/stores/v2/inventoryItems/:productId`).
   - Add integration tests in `packages/wix-mock/src/server.integration.test.ts` verifying the live Wix V3 & V1 routes and `GET /stores/v3/provision/version`.

2. **Live Wix REST Support in `packages/wix-client`:**
   - Add types to `WixClientConfig` (`packages/wix-client/src/client.ts`):
     - `export type WixAuthScheme = "auto" | "api-key" | "bearer";`
     - `export type WixWireFormat = "auto" | "canonical" | "wix-rest";`
     - `readonly authScheme?: WixAuthScheme;` (default `"auto"`: raw `apiKey` without `Bearer ` when `baseUrl` host ends with `wixapis.com`, `Bearer ${apiKey}` otherwise unless `apiKey` already starts with `Bearer `)
     - `readonly wireFormat?: WixWireFormat;` (default `"auto"`: `"wix-rest"` when `baseUrl` host ends with `wixapis.com`, `"canonical"` otherwise)
   - `createWixClientFromEnv` reads optional `WIX_AUTH_SCHEME` (`api-key` | `bearer` | `auto`) and `WIX_WIRE_FORMAT` (`wix-rest` | `canonical` | `auto`).
   - **`detectCatalogVersion()`:**
     - In `"wix-rest"` format: calls `GET /stores/v3/provision/version` (falling back to `GET /stores/v1/catalog/version` on `404`).
     - In `"canonical"` format: keeps calling `GET /stores/v1/catalog/version`.
   - **Live V3 Mappers & Upsert (`wireFormat === "wix-rest"`, `mode === "V3"`):**
     - `mapListingToLiveWixV3Payload(listing, options)` in `mappers.ts`: builds live Wix V3 payload (`slug: skuToWixHandle(listing.sku)`, `productType: "PHYSICAL"`, `variantsInfo.variants[0]` with `sku`, `price: { actualPrice: { amount: listing.price.toFixed(2) } }`, `inventoryItem: { trackQuantity, quantity, inStock }`, and `media.itemsInfo.items`).
     - In `upsertListing`: queries `POST /stores/v3/products/query` filtering by `slug` / `sku`:
       - If found (`products[0].id`): calls `PATCH /stores/v3/products/${encodeURIComponent(existingId)}` (`created: false`).
       - If not found: calls `POST /stores/v3/products-with-inventory` (`created: true`).
     - Extracts normalized `WixUpsertResult` (`wixProductId`, `handle`, `sku`, `inventory`, `retryCount`, `httpStatus`).
   - **Live V1 Upsert (`wireFormat === "wix-rest"`, `mode === "V1"`):**
     - Queries `POST /stores/v1/products/query` (`{ query: { filter: JSON.stringify({ sku: ready.sku }) } }`):
       - If found: `PATCH /stores/v1/products/${encodeURIComponent(existing.id)}` (`created: false`).
       - If not found: `POST /stores/v1/products` (`created: true`).
     - Updates inventory via `PATCH /stores/v2/inventoryItems/product/${encodeURIComponent(productId)}`.
   - Add unit tests in `mappers.test.ts` and integration tests in `client.integration.test.ts` verifying `wireFormat: "wix-rest"` + `authScheme: "api-key"` (raw `Authorization` header, no `Bearer` prefix) in both V3 and V1 modes against live loopback `@salvage/wix-mock`, including idempotent duplicate re-syncs and `429` recovery!

### Verification Steps

- [ ] Format all modified Task 2 files with Prettier.
- [ ] Run `pnpm --filter @salvage/wix-mock build`, `typecheck`, `lint`, `test` AND `pnpm --filter @salvage/wix-client build`, `typecheck`, `lint`, `test`.
- [ ] Commit Task 2 files (`feat(wix): add live Wix Stores REST wire format and API-key auth across client and mock (#24)`).

---

## Task 3: Next.js Runtime `.env.local` Loading, `.env.example` Templates, & Full CI Verification

**Files:**

- Modify: `apps/dealer-portal/src/lib/runtime.ts`
- Modify: `.env.example`
- Modify: `turbo.json` (pass through `WIX_AUTH_SCHEME`, `WIX_WIRE_FORMAT`, `DATABASE_SSL_REJECT_UNAUTHORIZED`)

### Specification

1. **`apps/dealer-portal/src/lib/runtime.ts`:**
   - Add a clean helper `resolveWixRuntimeEnv()` that starts from `process.env` and—ONLY when `process.env.VITEST !== "true"` and `process.env.NODE_ENV !== "test"`—fills any unset `WIX_*` variables (`WIX_API_KEY`, `WIX_SITE_ID`, `WIX_ACCOUNT_ID`, `WIX_API_BASE_URL`, `WIX_AUTH_SCHEME`, `WIX_WIRE_FORMAT`) from monorepo root `.env.local` then `.env` (using `dirname(fileURLToPath(import.meta.url))`, bundler-safe for `next build`!).
   - Pass the resolved env to `createWixClientFromEnv(resolvedEnv)` inside `getWixClient()`.

2. **`.env.example` & `turbo.json`:**
   - Add clear commented templates in `.env.example` for:
     - Remote Supabase Session Pooler URI (`postgresql://postgres.<project-ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres?sslmode=require`)
     - Live Wix Stores API (`WIX_API_BASE_URL=https://www.wixapis.com`, `WIX_AUTH_SCHEME=api-key`, `WIX_WIRE_FORMAT=wix-rest`)
     - Keep all active defaults strictly local/offline (`127.0.0.1:5432` and `http://127.0.0.1:4010`, preserving `infra` env tests!).
   - Add `WIX_AUTH_SCHEME`, `WIX_WIRE_FORMAT`, and `DATABASE_SSL_REJECT_UNAUTHORIZED` to `globalPassThroughEnv` in `turbo.json`.

3. **Full Offline CI Verification Gate:**
   - Run exact CI sequence (all must exit `0`):
     - `pnpm install --frozen-lockfile`
     - `pnpm run check:adr`
     - `pnpm run lint`
     - `pnpm run typecheck`
     - `pnpm run build`
     - `pnpm run test`
   - Commit Task 3 files (`feat(runtime): load root .env.local for Next.js apps and document remote Supabase/Wix config (#24)`).

4. **Post-Code Live Verification (Interactive With Maintainer):**
   - Once the maintainer adds their Supabase Session Pooler `DATABASE_URL` and live test Wix API credentials to gitignored `.env.local`:
     - Run `pnpm run db:migrate` against Supabase (`dbwwcczimayypixgkrzr`) and run `supabase_mcp:get_advisors` (`security` + `performance`) to verify RLS & zero warnings.
     - Start Dealer Portal (`:3003`) & Storefront (`:3002`) and smoke-test live Wix catalog detection + listing sync + storefront display!
