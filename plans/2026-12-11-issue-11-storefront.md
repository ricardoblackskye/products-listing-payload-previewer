# Issue #11 — Public Storefront (`apps/storefront`) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the Next.js 15 App Router public storefront in `apps/storefront` backed by `@salvage/types`, `@salvage/db`, and `@salvage/ui`, displaying synced antique listings on a searchable catalog grid using `<ListingCard />`, rendering dedicated item detail pages (`/listings/[sku]`) with full provenance and interactive media gallery, and serving a Google Merchant Center XML/JSON feed at `/api/feed/google-merchant`.

**Architecture:** Follow ADR-0009 conventions established in `apps/dealer-portal`: Next.js 15 App Router + React 19 on port `3000`, `transpilePackages: ["@salvage/types", "@salvage/ui"]`, `serverExternalPackages: ["pg", "@salvage/db"]`, webpack `.js` → `.ts`/`.tsx` `extensionAlias`, `next typegen && tsc --noEmit` typechecking, `export const dynamic = "force-dynamic"` on DB-backed routes, and zero outbound build-time network/font requests. Enforce public visibility strictly in `src/lib/catalog.ts` so only `SYNCED` listings appear on catalog views, detail pages, and the Google Merchant Center feed. Keep route handlers cleanly split into testable `src/lib/feed-handlers.ts` and thin Next.js `route.ts` wrappers.

**Tech Stack:** Next.js 15 (App Router), React 19, TypeScript 5.9, `@salvage/types`, `@salvage/db` (Drizzle ORM + PostgreSQL), `@salvage/ui`, Vitest 4, ESLint 9, Prettier.

---

## Scope & Guardrails

- **In Scope:**
  - Next.js 15 App Router setup in `apps/storefront` (`package.json`, `next.config.mjs`, `next-env.d.ts`, `tsconfig.json`, `vitest.config.ts`, delete obsolete `tsconfig.build.json`) + `pnpm-lock.yaml`
  - Preserve `apps/storefront/src/index.ts` and `src/index.test.ts` (required by ADR-0004)
  - Server runtime, catalog queries, and Google Merchant Center XML/JSON feed (`src/lib/runtime.ts`, `src/lib/catalog.ts`, `src/lib/google-merchant-feed.ts`, `src/lib/feed-handlers.ts`, `src/app/api/feed/google-merchant/route.ts`)
  - Storefront UI (`src/app/layout.tsx`, `src/app/globals.css`, `src/app/page.tsx`, `src/app/not-found.tsx`, `src/app/listings/[sku]/page.tsx`, `src/components/MediaGallery.tsx`)
  - Unit & PostgreSQL integration tests (`src/lib/google-merchant-feed.test.ts`, `src/lib/catalog-and-feed.integration.test.ts`)
- **Out of Scope:**
  - Playwright cross-app E2E suite & `README.md` benchmark runbook (Issue #12)
  - Modifying `apps/dealer-portal` or `packages/*`
  - Changes to `README.md` (preserve unstaged local user edit)
- **ADR Compliance:**
  - Conforms directly to ADR-0001 through ADR-0009 (specifically ADR-0009 port `3000`, `serverExternalPackages`, `extensionAlias`, `next typegen`, offline-safe builds, and ADR-0004 preserving `apps/storefront/src/index.ts`). No new ADR required; `pnpm run check:adr` must continue passing 9/9.

---

## File Map

| File                                                           | Responsibility                                                                      |
| -------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `apps/storefront/package.json`                                 | Add `next`, `react`, `react-dom`, `@types/react*`, port `3000` Next.js scripts      |
| `apps/storefront/next.config.mjs`                              | Configure `transpilePackages`, `serverExternalPackages`, and webpack `.js` alias    |
| `apps/storefront/next-env.d.ts`                                | Standard Next.js TypeScript ambient references                                      |
| `apps/storefront/tsconfig.json`                                | Next.js 15 App Router TypeScript config (`jsx: "preserve"`, `allowJs: true`)        |
| `apps/storefront/vitest.config.ts`                             | Vitest config including `*.test.ts`/`*.test.tsx` with ADR-0002 setup file           |
| `apps/storefront/src/lib/runtime.ts`                           | HMR-safe PostgreSQL singleton (`__salvageStorefrontDb`) & `StorefrontServices`      |
| `apps/storefront/src/lib/catalog.ts`                           | `SYNCED`-only catalog query, search/condition filtering, and SKU detail lookup      |
| `apps/storefront/src/lib/google-merchant-feed.ts`              | Pure GMC item mapper, XML escaper, RSS 2.0 (`xmlns:g`) XML & JSON feed renderers    |
| `apps/storefront/src/lib/feed-handlers.ts`                     | Testable `handleGoogleMerchantFeed` handler (`?format=xml\|json` & `Accept` header) |
| `apps/storefront/src/app/api/feed/google-merchant/route.ts`    | Thin Next.js App Router `GET` handler delegating to `handleGoogleMerchantFeed`      |
| `apps/storefront/src/app/layout.tsx` & `globals.css`           | Editorial gallery layout, navigation, feed links, system font stacks (offline-safe) |
| `apps/storefront/src/app/page.tsx`                             | `force-dynamic` catalog grid page using `<ListingCard />` with search/grade filter  |
| `apps/storefront/src/app/listings/[sku]/page.tsx`              | `force-dynamic` antique detail page with full provenance & `<MediaGallery />`       |
| `apps/storefront/src/app/not-found.tsx`                        | Friendly 404 page with link back to the storefront catalog                          |
| `apps/storefront/src/components/MediaGallery.tsx`              | Client media gallery with primary photo + clickable thumbnails + empty fallback     |
| `apps/storefront/src/lib/google-merchant-feed.test.ts`         | Pure unit tests for GMC mapping, XML escaping, RSS 2.0 structure, & JSON output     |
| `apps/storefront/src/lib/catalog-and-feed.integration.test.ts` | Live PostgreSQL integration tests for `SYNCED`-only catalog & feed HTTP responses   |

---

## Task 1: Next.js 15 App Router Scaffold, Catalog Queries, & Google Merchant Feed API

**Files:**

- Modify: `apps/storefront/package.json`
- Modify: `pnpm-lock.yaml` (via `pnpm install`)
- Create: `apps/storefront/next.config.mjs`
- Create: `apps/storefront/next-env.d.ts`
- Modify: `apps/storefront/tsconfig.json`
- Delete: `apps/storefront/tsconfig.build.json`
- Modify: `apps/storefront/vitest.config.ts`
- Create: `apps/storefront/src/lib/runtime.ts`
- Create: `apps/storefront/src/lib/catalog.ts`
- Create: `apps/storefront/src/lib/google-merchant-feed.ts`
- Create: `apps/storefront/src/lib/feed-handlers.ts`
- Create: `apps/storefront/src/app/api/feed/google-merchant/route.ts`

### Specification

1. **`apps/storefront/package.json` & Lockfile:**
   - Keep `"name": "@salvage/storefront"`, `"type": "module"`, and workspace dependencies (`@salvage/db`, `@salvage/types`, `@salvage/ui`).
   - Add `"next": "^15.3.0"`, `"react": "^19.1.0"`, `"react-dom": "^19.1.0"` to `dependencies`.
   - Add `"@types/react": "^19.1.0"`, `"@types/react-dom": "^19.1.0"` to `devDependencies`.
   - Scripts:

     ```json
     {
       "dev": "next dev -p 3000",
       "build": "next build",
       "start": "next start -p 3000",
       "lint": "eslint .",
       "typecheck": "next typegen && tsc --noEmit -p tsconfig.json",
       "test": "vitest run",
       "clean": "node -e \"const fs=require('node:fs'); fs.rmSync('.next',{recursive:true,force:true}); fs.rmSync('dist',{recursive:true,force:true})\""
     }
     ```

   - Run `pnpm install` to synchronize `pnpm-lock.yaml`, then verify `pnpm install --frozen-lockfile`.

2. **Next.js Config, TypeScript, & Vitest:**
   - `apps/storefront/next.config.mjs`: `transpilePackages: ["@salvage/types", "@salvage/ui"]`, `serverExternalPackages: ["pg", "@salvage/db"]`, and `webpack` `extensionAlias` (`".js": [".ts", ".tsx", ".js", ".jsx"]`).
   - `apps/storefront/next-env.d.ts`: standard Next.js ambient type references (already covered by root `eslint.config.mjs`).
   - `apps/storefront/tsconfig.json`: extends `../../tsconfig.base.json`, sets `"lib": ["ES2022", "DOM", "DOM.Iterable"]`, `"jsx": "preserve"`, `"noEmit": true`, `"incremental": true`, `"allowJs": true`, `"plugins": [{ "name": "next" }]`, `"include": ["next-env.d.ts", "src/**/*.ts", "src/**/*.tsx", ".next/types/**/*.ts"]`, `"exclude": ["node_modules"]`.
   - Delete obsolete `apps/storefront/tsconfig.build.json`.
   - `apps/storefront/vitest.config.ts`: include `["src/**/*.test.ts", "src/**/*.test.tsx"]`, keep `setupFiles: ["../../scripts/vitest.setup.mjs"]`.

3. **Runtime & Catalog Queries (`src/lib/runtime.ts`, `src/lib/catalog.ts`):**
   - `runtime.ts`: HMR-safe `globalThis.__salvageStorefrontDb` singleton (`getDbClient()`, `getListingRepository()`, `getStorefrontServices()`).
   - `catalog.ts`:
     - `export interface CatalogFilter { readonly query?: string; readonly conditionGrade?: ConditionGrade; }`
     - `export async function listPublishedListings(repository: ListingRepositoryContract, filter?: CatalogFilter): Promise<Listing[]>`:
       - Queries `await repository.list({ syncStatus: "SYNCED" })`.
       - Applies optional `conditionGrade` exact match and optional trimmed case-insensitive `query` substring filter across `sku`, `title`, `periodEra`, and `description`.
     - `export async function getPublishedListingBySku(repository: ListingRepositoryContract, sku: string): Promise<Listing | null>`:
       - Calls `await repository.findBySku(sku.trim())`; returns the listing ONLY if `listing !== null && listing.syncStatus === "SYNCED"`, else `null`.

4. **Google Merchant Center Feed (`src/lib/google-merchant-feed.ts`, `src/lib/feed-handlers.ts`, `src/app/api/feed/google-merchant/route.ts`):**
   - `google-merchant-feed.ts`:
     - `GoogleMerchantFeedItem`: `{ id, title, description, link, image_link, additional_image_link, availability: "in_stock", price, condition: "used", brand: "Salvage Hub", mpn, product_type, custom_label_0, custom_label_1, custom_label_2 }`.
     - `buildGoogleMerchantFeedItems(listings, origin)`: filters `listing.syncStatus === "SYNCED"`, normalizes trailing slashes on `origin`, builds `/listings/${encodeURIComponent(listing.sku)}` links, formats `price` as `${listing.price.toFixed(2)} ${listing.currency}`.
     - `escapeXml(value)`: escapes `&`, `<`, `>`, `"`, `'`.
     - `renderGoogleMerchantXml(items, options)`: produces UTF-8 RSS 2.0 XML (`xmlns:g="http://base.google.com/ns/1.0"`) with all `<g:*>` tags (omitting empty `<g:image_link>` / `<g:custom_label_2>` cleanly when empty, emitting one `<g:additional_image_link>` per extra media URL).
     - `renderGoogleMerchantJson(items, options)`: returns `{ channel: { title, link, description, generatedAt, itemCount }, items }`.
   - `feed-handlers.ts`:
     - `export async function handleGoogleMerchantFeed(request: Request, services = getStorefrontServices()): Promise<NextResponse>`:
       - Determines format from `?format=xml|json` (returns `400` on invalid value; if omitted, uses `"json"` when `Accept` header prefers `application/json` without `application/xml`/`text/xml`, else defaults to `"xml"`).
       - Resolves `origin` from `process.env.STOREFRONT_BASE_URL` or `new URL(request.url).origin`.
       - Fetches `listPublishedListings(services.repository)` and returns `200` with `application/xml; charset=utf-8` or `application/json; charset=utf-8` and `Cache-Control: no-store`.
   - `src/app/api/feed/google-merchant/route.ts`: exports ONLY `export async function GET(request: Request): Promise<NextResponse>` delegating to `handleGoogleMerchantFeed(request)`.

### Verification Steps

- [ ] Format modified/created text files (NOT `pnpm-lock.yaml`) with Prettier.
- [ ] Run `pnpm install --frozen-lockfile`, `pnpm run check:adr`, `pnpm --filter @salvage/storefront typecheck`, `lint`, `test`.
- [ ] Commit Task 1 files (`feat(storefront): scaffold Next.js 15 app, catalog queries, and Google Merchant feed API (#11)`).

---

## Task 2: Public Storefront Catalog Grid & Item Detail Pages

**Files:**

- Create: `apps/storefront/src/app/layout.tsx`
- Create: `apps/storefront/src/app/globals.css`
- Create: `apps/storefront/src/app/page.tsx`
- Create: `apps/storefront/src/app/not-found.tsx`
- Create: `apps/storefront/src/app/listings/[sku]/page.tsx`
- Create: `apps/storefront/src/components/MediaGallery.tsx`

### Specification

1. **`layout.tsx` & `globals.css`:**
   - Metadata: `title: "Salvage Hub — Architectural Salvage Catalog"`, descriptive tagline.
   - Semantic `<header>` with brand link (`/`), `"Catalog"` link, and Google Merchant Feed links (`XML` and `JSON`).
   - Warm architectural-salvage gallery styling in `globals.css` with system serif/sans font stacks (ZERO external Google Fonts / network fetches!).

2. **`page.tsx` (Catalog Grid):**
   - MUST export `export const dynamic = "force-dynamic";`.
   - Awaits Next.js 15 `searchParams: Promise<{ q?: string; condition?: string }>`, validates `condition` via `ConditionGradeSchema.safeParse`.
   - Loads published listings via `listPublishedListings(getListingRepository(), filter)` inside `try/catch` (rendering a clean diagnostic banner if DB is unavailable).
   - Renders search + condition filter `<form method="GET">` (`data-testid="catalog-search-input"`, `data-testid="catalog-condition-select"`, `data-testid="catalog-filter-submit"`).
   - Renders responsive grid (`data-testid="storefront-catalog-grid"`) of published listings using `<ListingCard {...toStorefrontCardProps(listing)} footer={...} />` from `@salvage/ui`, with each item wrapped/linked (`data-testid="catalog-item-${listing.sku}"`) to `/listings/${encodeURIComponent(listing.sku)}`.
   - Renders a clear empty state (`data-testid="catalog-empty-state"`) when no synced items match.

3. **`listings/[sku]/page.tsx` (Item Detail Page) & `MediaGallery.tsx` & `not-found.tsx`:**
   - `listings/[sku]/page.tsx` MUST export `export const dynamic = "force-dynamic";`.
   - Awaits `params: Promise<{ sku: string }>`, safely decodes `sku` (calling `notFound()` on malformed URI or when `getPublishedListingBySku` returns `null`).
   - Renders `<article data-testid="listing-detail" data-sku={listing.sku}>`:
     - Back link (`← Back to Catalog`, `href="/"`).
     - `<MediaGallery mediaUrls={listing.mediaUrls} title={listing.title} />` (`"use client"`, primary photo + interactive thumbnail selector when `mediaUrls.length > 1` + accessible fallback when empty).
     - Full title (`<h1>`), formatted price (`formatPrice`), condition badge (`CONDITION_GRADE_LABELS[listing.conditionGrade]`), period/era, formatted dimensions (`formatDimensions` including weight when present), SKU, Wix catalog verification (`wixProductId` + `formatSyncTimestamp`), and full description (`data-testid="listing-detail-description"`).
   - `not-found.tsx`: clean 404 screen with link back to `/`.

### Verification Steps

- [ ] Format all 6 Task 2 files with Prettier.
- [ ] Run `pnpm --filter @salvage/storefront lint`, `typecheck`, `build` (verifying `next build` succeeds cleanly offline!), and `test`.
- [ ] Commit Task 2 files (`feat(storefront): build catalog grid, item detail view, and media gallery UI (#11)`).

---

## Task 3: Unit & PostgreSQL Integration Tests + Full CI Verification

**Files:**

- Create: `apps/storefront/src/lib/google-merchant-feed.test.ts`
- Create: `apps/storefront/src/lib/catalog-and-feed.integration.test.ts`

### Specification

1. **`apps/storefront/src/lib/google-merchant-feed.test.ts` (Pure Unit Tests):**
   - `buildGoogleMerchantFeedItems`: includes ONLY `SYNCED` listings (excludes `DRAFT`/`READY`/`FAILED`), maps `id`/`mpn` to `sku`, formats `price` as `"1250.00 USD"`, constructs encoded `/listings/<sku>` links without double slashes, splits primary `image_link` and `additional_image_link`, sets `availability: "in_stock"`, `condition: "used"`, `custom_label_0..2`.
   - `escapeXml` & `renderGoogleMerchantXml`: outputs valid XML declaration + `<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">`, properly escapes `&`, `<`, `>`, `"`, `'` in titles/descriptions, renders `<g:additional_image_link>` for multi-image listings, omits empty optional tags cleanly.
   - `renderGoogleMerchantJson`: outputs expected `channel` metadata (`itemCount`, `link`) and `items` array.

2. **`apps/storefront/src/lib/catalog-and-feed.integration.test.ts` (Live PostgreSQL Integration Tests):**
   - Runs `runMigrations()`, creates `createDbClient()` + `createListingRepository(dbClient.db)`.
   - Uses isolated SKU prefix `SF-INT-` (cleaned up via `repository.list()` + `repository.deleteById()` in `beforeEach`/`afterAll`, guarded `afterAll` teardown) so tests never collide with `@salvage/db` (`ITEST-DB-*`), `@salvage/dealer-portal` (`DP-INT-*`), or seeded `SLV-*` rows during concurrent `turbo run test`!
   - Test scenarios:
     1. **Catalog visibility & filtering:** Seeds 2 `SYNCED` listings (different eras & condition grades) + 1 `DRAFT` + 1 `READY` listing. Verifies `listPublishedListings` returns only `SYNCED` `SF-INT-` items (excludes `DRAFT`/`READY`), supports search query (`q`) and `conditionGrade` filter, and `getPublishedListingBySku` returns the `SYNCED` item while returning `null` for `DRAFT`, `READY`, and unknown SKUs.
     2. **Google Merchant Center XML feed (`GET /api/feed/google-merchant`):** Calls `handleGoogleMerchantFeed` with a scoped `SF-INT-` repository wrapper (preventing shared-DB cross-test noise), verifies HTTP `200`, `content-type: application/xml; charset=utf-8`, RSS 2.0 `<g:id>` / `<g:price>` / `<g:link>` / `<g:image_link>` / `<g:additional_image_link>` for the `SYNCED` items, and verifies `DRAFT`/`READY` SKUs are absent.
     3. **Google Merchant Center JSON feed & format negotiation (`?format=json`, `Accept: application/json`, invalid `?format=csv` → `400`):** Verifies HTTP `200`, `content-type: application/json; charset=utf-8`, `channel.itemCount === 2`, structured `items` matching `@salvage/types` fields, `Accept: application/json` auto-negotiation, and `400` on unsupported `format`.

### Verification Steps

- [ ] Format both Task 3 test files with Prettier.
- [ ] Run full monorepo verification suite in exact CI order (all must exit `0`):
  - `pnpm install --frozen-lockfile`
  - `pnpm run check:adr`
  - `pnpm run lint`
  - `pnpm run typecheck`
  - `pnpm run build`
  - `pnpm run test`
- [ ] Commit Task 3 files (`test(storefront): add Google Merchant feed unit tests and catalog integration tests (#11)`).
