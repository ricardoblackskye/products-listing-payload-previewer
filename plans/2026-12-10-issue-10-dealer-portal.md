# Issue #10 — Dealer Portal (`apps/dealer-portal`) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the Next.js 15 App Router dealer portal in `apps/dealer-portal` wired to `@salvage/types`, `@salvage/db`, `@salvage/wix-client`, and `@salvage/ui`, enabling operators to create/edit antique listings with live `<ListingCard />` previews and `<ValidationAlertList />` diagnostics, trigger single or batch syncs to Wix Stores (`wix-mock`), persist sync status transitions and `sync_events` in PostgreSQL, inspect error diagnostics, and safely re-sync failed listings without creating duplicates.

**Architecture:** Scaffold Next.js 15 App Router (`next@15`, `react@19`, `react-dom@19`, port `3001`) with `serverExternalPackages: ["pg"]` and `transpilePackages` for workspace packages, zero outbound font/network fetches during `next build`, and `export const dynamic = "force-dynamic"` on DB-backed pages so CI builds succeed offline. Isolate sync orchestration (`src/lib/sync-service.ts`) and runtime singletons (`src/lib/runtime.ts`) from Next.js HTTP Route Handlers (`src/app/api/listings/**`) with injectable `{ repository, wixClient }` service dependencies so integration tests run deterministically against real PostgreSQL and live loopback `@salvage/wix-mock`. Record the Next.js App Router architecture in ADR-0009 and extend `scripts/lib/adr-drift.mjs`.

**Tech Stack:** Next.js 15 (App Router), React 19, TypeScript 5.9, `@salvage/types`, `@salvage/db` (Drizzle ORM + PostgreSQL), `@salvage/wix-client`, `@salvage/ui`, `@salvage/wix-mock` (devDependency for integration tests), Vitest 4, ESLint 9, Prettier.

---

## Scope & Guardrails

- **In Scope:**
  - Next.js 15 App Router setup in `apps/dealer-portal` (`package.json`, `next.config.mjs`, `next-env.d.ts`, `tsconfig.json`, `vitest.config.ts`) + `pnpm-lock.yaml` + ignoring `**/next-env.d.ts` in root `eslint.config.mjs`
  - Preserve `apps/dealer-portal/src/index.ts` and `src/index.test.ts` (required by ADR-0004)
  - Runtime singletons & sync orchestration (`src/lib/runtime.ts`, `src/lib/sync-service.ts`)
  - API routes (`src/app/api/listings/route.ts`, `src/app/api/listings/[id]/route.ts`, `src/app/api/listings/[id]/sync/route.ts`, `src/app/api/listings/sync/route.ts`)
  - App Router UI (`src/app/layout.tsx`, `src/app/globals.css`, `src/app/page.tsx`, `src/components/DealerPortalWorkspace.tsx`, `src/components/ListingTable.tsx`, `src/components/ListingEditor.tsx`)
  - End-to-end integration tests against PostgreSQL + live `@salvage/wix-mock` (`src/lib/sync-routes.integration.test.ts`)
  - **ADR-0009** (`docs/adr/0009-nextjs-app-router-dealer-portal-and-sync-orchestration.md`), `docs/adr/README.md`, `scripts/lib/adr-drift.mjs`, `scripts/__tests__/adr-drift.test.ts`
- **Out of Scope:**
  - Public Storefront app (`apps/storefront`, Issue #11)
  - Playwright browser E2E suite & `README.md` runbook (Issue #12)
  - Changes to `README.md` (preserve unstaged local user edit)
- **CI & Offline Safety:**
  - `pnpm run typecheck` runs BEFORE `pnpm run build` in `.github/workflows/ci.yml`; therefore `apps/dealer-portal` `"typecheck"` runs `next typegen && tsc --noEmit -p tsconfig.json` so `.next/types` always exists prior to `tsc`.
  - No `next/font/google` or external network calls during build or test; `page.tsx` exports `dynamic = "force-dynamic"`.

---

## File Map

| File                                                                      | Responsibility                                                               |
| ------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `apps/dealer-portal/package.json`                                         | Add `next`, `react`, `react-dom`, `@salvage/wix-mock` (dev), Next.js scripts |
| `apps/dealer-portal/next.config.mjs`                                      | Configure `transpilePackages` and `serverExternalPackages: ["pg"]`           |
| `apps/dealer-portal/next-env.d.ts`                                        | Standard Next.js TypeScript ambient references                               |
| `apps/dealer-portal/tsconfig.json`                                        | Next.js App Router TypeScript config (`jsx: "preserve"`, `plugins: [next]`)  |
| `apps/dealer-portal/vitest.config.ts`                                     | Vitest config wired to `../../scripts/vitest.setup.mjs`                      |
| `eslint.config.mjs`                                                       | Add `**/next-env.d.ts` to global ignores                                     |
| `apps/dealer-portal/src/lib/runtime.ts`                                   | HMR-safe PostgreSQL + WixClient singleton provider & `DealerPortalServices`  |
| `apps/dealer-portal/src/lib/sync-service.ts`                              | Single/batch sync orchestration, readiness evaluation, audit event recording |
| `apps/dealer-portal/src/app/api/listings/route.ts`                        | `GET`/`POST /api/listings` + testable handler exports                        |
| `apps/dealer-portal/src/app/api/listings/[id]/route.ts`                   | `GET`/`PATCH`/`DELETE /api/listings/[id]` + testable handler exports         |
| `apps/dealer-portal/src/app/api/listings/[id]/sync/route.ts`              | `POST /api/listings/[id]/sync` single-item Wix sync endpoint                 |
| `apps/dealer-portal/src/app/api/listings/sync/route.ts`                   | `POST /api/listings/sync` batch Wix sync endpoint                            |
| `apps/dealer-portal/src/app/layout.tsx` & `globals.css`                   | Root HTML layout and clean warm-editorial CSS tokens (zero external fonts)   |
| `apps/dealer-portal/src/app/page.tsx`                                     | `force-dynamic` server entry loading listings & latest sync events           |
| `apps/dealer-portal/src/components/DealerPortalWorkspace.tsx`             | Interactive portal shell: filters, editor toggle, single/batch sync actions  |
| `apps/dealer-portal/src/components/ListingTable.tsx`                      | Staged listings table with `<SyncStatusBadge />`, Wix IDs, error diagnostics |
| `apps/dealer-portal/src/components/ListingEditor.tsx`                     | Create/edit form with live `@salvage/types` validation & `<ListingCard />`   |
| `apps/dealer-portal/src/lib/sync-routes.integration.test.ts`              | Live PostgreSQL + `@salvage/wix-mock` integration tests for all API routes   |
| `docs/adr/0009-nextjs-app-router-dealer-portal-and-sync-orchestration.md` | ADR-0009 documenting Next.js 15 App Router & DB-backed sync orchestration    |
| `docs/adr/README.md`, `scripts/lib/adr-drift.mjs`, `adr-drift.test.ts`    | Register and enforce `[ADR-0009]` invariants in automated drift guard        |

---

## Task 1: Next.js 15 App Router Scaffold, Runtime Singletons, & ADR-0009

**Files:**

- Modify: `apps/dealer-portal/package.json`
- Modify: `pnpm-lock.yaml` (via `pnpm install`)
- Create: `apps/dealer-portal/next.config.mjs`
- Create: `apps/dealer-portal/next-env.d.ts`
- Modify: `apps/dealer-portal/tsconfig.json`
- Delete or keep unused: `apps/dealer-portal/tsconfig.build.json` (remove if unused by `next build` so no dead config remains)
- Modify: `apps/dealer-portal/vitest.config.ts`
- Modify: `eslint.config.mjs`
- Create: `apps/dealer-portal/src/lib/runtime.ts`
- Create: `docs/adr/0009-nextjs-app-router-dealer-portal-and-sync-orchestration.md`
- Modify: `docs/adr/README.md`
- Modify: `scripts/lib/adr-drift.mjs`
- Modify: `scripts/__tests__/adr-drift.test.ts`

### Specification

1. **`apps/dealer-portal/package.json`:**
   - Keep `"name": "@salvage/dealer-portal"`, `"type": "module"`, and workspace dependencies (`@salvage/db`, `@salvage/types`, `@salvage/ui`, `@salvage/wix-client`).
   - Add `"next": "^15.3.0"`, `"react": "^19.1.0"`, `"react-dom": "^19.1.0"` to `dependencies`.
   - Add `"@salvage/wix-mock": "workspace:*"`, `"@types/react": "^19.1.0"`, `"@types/react-dom": "^19.1.0"` to `devDependencies`.
   - Scripts:

     ```json
     {
       "dev": "next dev -p 3001",
       "build": "next build",
       "start": "next start -p 3001",
       "lint": "eslint .",
       "typecheck": "next typegen && tsc --noEmit -p tsconfig.json",
       "test": "vitest run",
       "clean": "node -e \"const fs=require('node:fs'); fs.rmSync('.next',{recursive:true,force:true}); fs.rmSync('dist',{recursive:true,force:true})\""
     }
     ```

   - Run `pnpm install` (updating `pnpm-lock.yaml`) and verify `pnpm install --frozen-lockfile`.

2. **Next.js Config, TypeScript, & ESLint:**
   - `apps/dealer-portal/next.config.mjs`:

     ```js
     /** @type {import("next").NextConfig} */
     const nextConfig = {
       transpilePackages: ["@salvage/types", "@salvage/ui", "@salvage/wix-client", "@salvage/db"],
       serverExternalPackages: ["pg"],
     };

     export default nextConfig;
     ```

   - `apps/dealer-portal/next-env.d.ts`: standard Next.js ambient type references (`/// <reference types="next" />` and `/// <reference types="next/image-types/global" />`).
   - `eslint.config.mjs`: add `"**/next-env.d.ts"` to the `ignores` array.
   - `apps/dealer-portal/tsconfig.json`: extends `../../tsconfig.base.json`, sets `"jsx": "preserve"`, `"lib": ["ES2022", "DOM", "DOM.Iterable"]`, `"noEmit": true`, `"incremental": true`, `"plugins": [{ "name": "next" }]`, `"include": ["next-env.d.ts", "src/**/*.ts", "src/**/*.tsx", ".next/types/**/*.ts"]`, `"exclude": ["node_modules"]`.
   - `apps/dealer-portal/vitest.config.ts`: `include: ["src/**/*.test.ts", "src/**/*.test.tsx"]`, keeping `setupFiles: ["../../scripts/vitest.setup.mjs"]` (ADR-0002).
   - Remove obsolete `apps/dealer-portal/tsconfig.build.json` since `build` is now `next build`.

3. **`apps/dealer-portal/src/lib/runtime.ts`:**
   - Defines `export interface DealerPortalServices { readonly repository: ListingRepositoryContract; readonly wixClient: WixClient; }`.
   - Caches a single `DbClientHandle` on `globalThis` (preventing pool leaks on Next.js HMR reloads) via `getDbClient()` and exposes `getListingRepository()`, `getWixClient()` (wrapping `createWixClientFromEnv()`), and `getDealerPortalServices()`.

4. **ADR-0009 & Drift Guard:**
   - Create `docs/adr/0009-nextjs-app-router-dealer-portal-and-sync-orchestration.md` (`# 0009 — Next.js 15 App Router apps with server-side Wix sync orchestration`, Date `2026-12-10`, Status `Accepted`, sections `Context`, `Decision`, `Consequences`).
   - Register row `0009` in `docs/adr/README.md` (and update `ADR-0001` through `ADR-0009`).
   - Add `[ADR-0009]` check in `scripts/lib/adr-drift.mjs` verifying `apps/dealer-portal/package.json` depends on `next`, `react`, and `react-dom`, and `apps/dealer-portal/next.config.mjs` declares `serverExternalPackages` containing `"pg"`.
   - Update `scripts/__tests__/adr-drift.test.ts` (`adrCount >= 9`, `checksRun === 9`).

### Verification Steps

- [ ] Format modified/created text files (NOT `pnpm-lock.yaml` or `next-env.d.ts`) with Prettier.
- [ ] Run `pnpm install --frozen-lockfile`, `pnpm run check:adr`, `pnpm --filter @salvage/dealer-portal typecheck`, `lint`, `test`, and `pnpm run test:infra`.
- [ ] Commit Task 1 files (`chore(dealer-portal): scaffold Next.js 15 App Router runtime and ADR-0009 (#10)`).

---

## Task 2: Sync Orchestration Service & Next.js App Router API Routes

**Files:**

- Create: `apps/dealer-portal/src/lib/sync-service.ts`
- Create: `apps/dealer-portal/src/app/api/listings/route.ts`
- Create: `apps/dealer-portal/src/app/api/listings/[id]/route.ts`
- Create: `apps/dealer-portal/src/app/api/listings/[id]/sync/route.ts`
- Create: `apps/dealer-portal/src/app/api/listings/sync/route.ts`

### Specification

1. **`apps/dealer-portal/src/lib/sync-service.ts`:**
   - `export interface ListingWithSyncDetails`:
     - `readonly listing: Listing;`
     - `readonly latestSyncEvent: SyncEvent | null;`
     - `readonly readiness: ValidationResult<WixSyncReadyListing>;`
   - `export interface SyncListingOutcome`:
     - `readonly ok: boolean;`
     - `readonly listing: Listing;`
     - `readonly syncEvent: SyncEvent | null;`
     - `readonly wixProductId: string | null;`
     - `readonly catalogVersion: WixCatalogMode | null;`
     - `readonly httpStatus: number | null;`
     - `readonly retryCount: number;`
     - `readonly errorMessage: string | null;`
     - `readonly validationErrors?: readonly ValidationFieldError[];`
   - `export interface BatchSyncOutcome`:
     - `readonly total: number;`
     - `readonly succeeded: number;`
     - `readonly failed: number;`
     - `readonly results: readonly SyncListingOutcome[];`
   - `export async function listListingsWithDetails(repository: ListingRepositoryContract, filter?: ListListingsFilter): Promise<ListingWithSyncDetails[]>`:
     - Loads listings and for each computes `latestSyncEvent` (`(await repository.listSyncEvents(listing.id))[0] ?? null`) and `readiness = preflightListingForWix(listing)`.
   - `export async function syncSingleListing(listingId: string, services: DealerPortalServices): Promise<SyncListingOutcome>`:
     1. Fetches listing via `repository.findById(listingId)`; throws `ListingNotFoundError` if missing.
     2. Runs `const preflight = preflightListingForWix(listing)`. If `!preflight.valid`: returns `{ ok: false, listing, syncEvent: null, wixProductId: listing.wixProductId, catalogVersion: null, httpStatus: null, retryCount: 0, errorMessage: "Listing failed Wix sync readiness validation", validationErrors: preflight.errors }` without mutating DB state or calling Wix.
     3. Transitions listing to `"SYNCING"` via `repository.transitionSyncStatus(listing.id, "SYNCING")`.
     4. Tracks `detectedMode: WixCatalogMode | null = null`. Inside `try`:
        - `detectedMode = await services.wixClient.detectCatalogVersion();`
        - `const upsertResult = await services.wixClient.upsertListing(listing);`
        - Transitions listing to `"SYNCED"` with `{ wixProductId: upsertResult.wixProductId, lastSyncedAt: new Date().toISOString() }`.
        - Persists `SUCCESS` audit event via `repository.recordSyncEvent({ listingId: listing.id, catalogVersion: upsertResult.catalogVersion, status: "SUCCESS", httpStatus: upsertResult.httpStatus, retryCount: upsertResult.retryCount, errorMessage: null })`.
        - Returns `{ ok: true, listing: syncedListing, syncEvent, wixProductId: upsertResult.wixProductId, catalogVersion: upsertResult.catalogVersion, httpStatus: upsertResult.httpStatus, retryCount: upsertResult.retryCount, errorMessage: null }`.
     5. Inside `catch (error)`:
        - Extracts `httpStatus` (`error instanceof WixApiError ? error.status : null`), `retryCount` (`error instanceof WixApiError || error instanceof WixNetworkError ? error.retryCount : 0`), `errorMessage` (`error instanceof Error ? error.message : String(error)`), and `catalogVersion = detectedMode ?? "V3"`.
        - Transitions listing to `"FAILED"` (preserving any existing `wixProductId`).
        - Records `FAILED` `sync_events` row (`listingId: listing.id, catalogVersion, status: "FAILED", httpStatus, retryCount, errorMessage`).
        - Returns `{ ok: false, listing: failedListing, syncEvent, wixProductId: failedListing.wixProductId, catalogVersion, httpStatus, retryCount, errorMessage }`.
   - `export async function syncBatchListings(listingIds: readonly string[] | undefined, services: DealerPortalServices): Promise<BatchSyncOutcome>`:
     - If `listingIds && listingIds.length > 0`, deduplicates IDs preserving order; otherwise queries `repository.list()` and selects all listings whose `syncStatus === "READY" || syncStatus === "FAILED"`.
     - Syncs each listing sequentially via `syncSingleListing` (catching `ListingNotFoundError` cleanly if a requested ID no longer exists) and returns `{ total, succeeded, failed, results }`.

2. **API Route Handlers (`src/app/api/listings/**`):**
   - Every route exports BOTH Next.js route handlers (`GET`, `POST`, `PATCH`, `DELETE`) AND pure testable handler helpers accepting optional `services` (`DealerPortalServices`) so Task 4 integration tests can run directly against PostgreSQL + ephemeral `wix-mock`!
   - `GET /api/listings`: supports optional `?syncStatus=DRAFT|READY|SYNCING|SYNCED|FAILED` (returns `400` on invalid filter), returns `200 { listings }`.
   - `POST /api/listings`: parses JSON safely (`400` on malformed JSON), validates via `CreateListingInputSchema.safeParse` (`400 { error, errors }` via `formatZodErrors`), creates via `repository.create`, returns `201 { listing, readiness }`; maps `DuplicateSkuError` to `409 { error, code: "DUPLICATE_SKU" }`.
   - `GET /api/listings/[id]`: validates UUID (`400` if invalid UUID), returns `200 { listing, syncEvents, readiness }` or `404`.
   - `PATCH /api/listings/[id]`: validates UUID + `UpdateListingInputSchema.safeParse`, updates via `repository.update`, returns `200 { listing, readiness }`; maps `ListingNotFoundError` → `404`, `DuplicateSkuError` → `409`, `InvalidSyncStateTransitionError` → `409`.
   - `DELETE /api/listings/[id]`: validates UUID, deletes via `repository.deleteById`, returns `200 { deleted: true }` or `404`.
   - `POST /api/listings/[id]/sync`: validates UUID, runs `syncSingleListing(id, services)`:
     - `ok: true` → `200` with `SyncListingOutcome`
     - `validationErrors` present → `422` with `SyncListingOutcome`
     - `ListingNotFoundError` → `404`
     - upstream Wix failure (`ok: false`, no `validationErrors`) → `502` with `SyncListingOutcome` (including persisted `listing` in `FAILED` state and `syncEvent` diagnostics)
   - `POST /api/listings/sync`: parses optional `{ listingIds?: string[] }` JSON body (`400` if invalid array/non-strings), runs `syncBatchListings(listingIds, services)`, returns `200` with `BatchSyncOutcome`.

### Verification Steps

- [ ] Format all 5 Task 2 files with Prettier.
- [ ] Run `pnpm --filter @salvage/dealer-portal typecheck`, `lint`, `test`.
- [ ] Commit Task 2 files (`feat(dealer-portal): add Wix sync orchestration service and listing API routes (#10)`).

---

## Task 3: Dealer Portal App Router UI (Table, Create/Edit Form, Live Preview)

**Files:**

- Create: `apps/dealer-portal/src/app/layout.tsx`
- Create: `apps/dealer-portal/src/app/globals.css`
- Create: `apps/dealer-portal/src/app/page.tsx`
- Create: `apps/dealer-portal/src/components/DealerPortalWorkspace.tsx`
- Create: `apps/dealer-portal/src/components/ListingTable.tsx`
- Create: `apps/dealer-portal/src/components/ListingEditor.tsx`

### Specification

1. **`layout.tsx` & `globals.css`:**
   - Clean metadata (`title: "Salvage Hub — Dealer Portal"`), semantic `<header>` / `<main>` shell, warm neutral architectural-salvage CSS tokens and utility classes in `globals.css` (system serif/sans stacks, zero external network fonts).

2. **`page.tsx`:**
   - `export const dynamic = "force-dynamic";`
   - Server Component calling `listListingsWithDetails(getListingRepository())` inside a `try/catch` so if DB is unreachable or unmigrated it renders an actionable diagnostic alert rather than an unhandled 500 crash.
   - Renders `<DealerPortalWorkspace initialListings={listings} initialLoadError={loadError} />`.

3. **`DealerPortalWorkspace.tsx` (`"use client"`):**
   - Summary KPI strip (Total Staged, Ready, Synced, Failed counts).
   - Action toolbar: `"New Listing"` button (`data-testid="new-listing-button"`), `"Sync Ready & Failed"` batch button (`data-testid="batch-sync-button"`), `"Sync Selected (N)"` button when rows are checked, and status filter pills (`ALL`, `DRAFT`, `READY`, `SYNCING`, `SYNCED`, `FAILED`).
   - Feedback banner (`role="status"` / `role="alert"`) displaying single/batch sync outcomes (including `wixProductId`, `catalogVersion`, `retryCount`, or failure diagnostics).
   - Toggles `<ListingEditor />` cleanly for creating or editing a listing, refreshing list state from `GET /api/listings` after mutations/syncs.

4. **`ListingTable.tsx` (`"use client"`):**
   - Displays checkbox selection, SKU, title, formatted price, `<SyncStatusBadge status={listing.syncStatus} lastSyncedAt={listing.lastSyncedAt} />`, Wix Product ID (monospace pill or `"—"`), Diagnostics column (shows latest failed `syncEvent.errorMessage` + `HTTP <status>` + `retries: <n>`, or preflight warning count if not Wix-ready, or `"Ready"`/`"OK"`), and row action buttons (`Edit`, `Sync` / `Re-sync` with loading state and `data-testid="sync-row-<sku>"`).

5. **`ListingEditor.tsx` (`"use client"`):**
   - Side-by-side responsive layout:
     - **Left:** Create/Edit form with labeled inputs (`data-testid="input-sku"`, `input-title`, `input-description`, `input-price`, `input-currency`, `input-period-era`, `input-condition-grade`, `input-width`, `input-height`, `input-depth`, `input-unit`, `input-weight-kg`, `input-media-urls`, `input-sync-status`) and submit/cancel buttons (`data-testid="save-listing-button"`).
     - **Right:** Live preview panel rendering `<ListingCard listing={previewListing} />` from `@salvage/ui` updating on every keystroke, plus live `<ValidationAlertList errors={wixReadinessErrors} title="Wix Sync Readiness" />` computed with `validateForWixSync` from `@salvage/types`!
   - Also displays server validation or duplicate SKU errors via `<ValidationAlertList />`.

### Verification Steps

- [ ] Format all 6 Task 3 files with Prettier.
- [ ] Run `pnpm --filter @salvage/dealer-portal typecheck`, `lint`, `build` (verifying `next build` succeeds cleanly offline!), and `test`.
- [ ] Commit Task 3 files (`feat(dealer-portal): build staged listings table, form editor, and live preview UI (#10)`).

---

## Task 4: Sync API Route Integration Tests & Full Monorepo Verification

**Files:**

- Create: `apps/dealer-portal/src/lib/sync-routes.integration.test.ts`

### Specification

1. **`apps/dealer-portal/src/lib/sync-routes.integration.test.ts`:**
   - Runs `runMigrations()` from `@salvage/db` in `beforeAll`, creates a PostgreSQL client via `createDbClient()` and `createListingRepository(client.db)`, and starts a live ephemeral `createWixMockServer({ mode: "V3", expectedApiKey: "dp-key", expectedSiteId: "dp-site", expectedAccountId: "dp-acct" })` on `127.0.0.1:0`.
   - Uses a deterministic unique SKU prefix (`DP-INT-`) and deletes only `DP-INT-%` rows in `beforeEach`/`afterAll` + resets `wix-mock` in `beforeEach` + stops mock and closes DB client cleanly in `afterAll` (guarded against undefined handles).
   - Injects fast `sleep: async () => {}` into `createWixClient` retry config so `429` tests run in milliseconds.
   - Required integration test scenarios:
     1. **Create & validation (`handleCreateListing` + `handleListListings`):**
        - Invalid payload returns `400` with structured `errors` array.
        - Valid payload returns `201` with persisted `listing` and `readiness.valid === true`.
        - Duplicate SKU returns `409` (`DUPLICATE_SKU`).
     2. **Single sync V3 (`handleSyncSingleListing`) + idempotent re-sync:**
        - Syncs created `READY` listing against live `wix-mock`: returns `200`, `ok: true`, `listing.syncStatus === "SYNCED"`, non-empty `wixProductId`, `syncEvent.status === "SUCCESS"`, `syncEvent.catalogVersion === "V3"`, `syncEvent.httpStatus === 201`.
        - Verifies PostgreSQL persisted `SYNCED` + `wixProductId` + `sync_events` row AND `wix-mock` has `1` product + `1` paired inventory item.
        - Updates listing title/price via `handleUpdateListing` and re-syncs via `handleSyncSingleListing`: returns `200` with identical `wixProductId`, `httpStatus === 200`, `wix-mock` still has exactly `1` product and `1` inventory item (no duplicates), and PostgreSQL has `2` `sync_events` rows.
     3. **Failed sync diagnostics & safe re-sync recovery:**
        - Configures `wix-mock` with `throttle429Count: 5` (with `maxRetries: 1`): `handleSyncSingleListing` returns `502` with `ok: false`, listing transitions to `FAILED` in PostgreSQL, and a `FAILED` `sync_events` row is recorded with `httpStatus: 429`, `retryCount: 1`, and non-empty `errorMessage`.
        - Resets throttle (`throttle429Count: 0`) and re-syncs the `FAILED` listing: returns `200`, transitions `FAILED` → `SYNCED`, and creates exactly `1` product in `wix-mock`.
     4. **Preflight validation fail-fast (`422`):**
        - Creates a `DRAFT` listing with `mediaUrls: []` (`201`, `readiness.valid === false`).
        - Calling `handleSyncSingleListing` returns `422` with `validationErrors` referencing `mediaUrls`, leaves listing `syncStatus === "DRAFT"`, and sends `0` requests to `wix-mock`.
     5. **Batch sync (`handleBatchSyncListings`):**
        - Seeds 2 `READY` listings + 1 invalid `DRAFT` listing; calls `handleBatchSyncListings` with all 3 IDs (and also tests default `READY`/`FAILED` selection when `listingIds` is omitted).
        - Asserts exact `{ total, succeeded, failed }` counts, `SYNCED` state persisted in PostgreSQL, and zero duplicate products in `wix-mock`.

### Verification Steps

- [ ] Format `apps/dealer-portal/src/lib/sync-routes.integration.test.ts` with Prettier.
- [ ] Run full monorepo verification suite in exact CI order (all must exit `0`):
  - `pnpm install --frozen-lockfile`
  - `pnpm run check:adr`
  - `pnpm run lint`
  - `pnpm run typecheck`
  - `pnpm run build`
  - `pnpm run test`
- [ ] Commit Task 4 file (`test(dealer-portal): add PostgreSQL and wix-mock integration tests for sync routes (#10)`).
