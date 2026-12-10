# Issue #8 — Wix Ingestion Client (`packages/wix-client`) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a resilient, typed Wix Stores REST ingestion client in `packages/wix-client` that detects and caches site catalog version (`V1` vs `V3`), performs idempotent product + inventory upserts using deterministic SKU-derived handles, recovers automatically from `429` and transient `5xx` errors via bounded exponential backoff with jitter, and passes full integration tests against `packages/wix-mock`.

**Architecture:** Implement a zero-external-runtime-dependency typed HTTP client using Node 22 native `fetch` and `@salvage/types` Zod v4 contracts (consistent with ADR-0004 and ADR-0005). Split responsibilities cleanly into `errors.ts` (typed validation/API/network errors carrying `httpStatus` and `retryCount` for downstream `SyncEvent` audit logging), `mappers.ts` (pure canonical `WixSyncReadyListing` → Wix V3/V1 payload mappers), `retry.ts` (bounded exponential backoff with jitter and `Retry-After` parsing), and `client.ts` (per-site cached `detectCatalogVersion()` and version-routed idempotent `upsertListing()`). Wire `@salvage/wix-mock` as a workspace `devDependency` for live loopback integration tests without violating the offline network guard.

**Tech Stack:** TypeScript 5.x (`NodeNext` ESM, `strict`, `noUncheckedIndexedAccess`), Node 22 native `fetch` / `AbortSignal.timeout`, `@salvage/types` (Zod v4), `@salvage/wix-mock` (devDependency for integration tests), Vitest 4, ESLint 9, Prettier.

---

## Scope & Guardrails

- **In Scope:**
  - `packages/wix-client/src/errors.ts`
  - `packages/wix-client/src/mappers.ts` + `packages/wix-client/src/mappers.test.ts`
  - `packages/wix-client/src/retry.ts` + `packages/wix-client/src/retry.test.ts`
  - `packages/wix-client/src/client.ts`
  - `packages/wix-client/src/index.ts` (preserving `WIX_CLIENT_PACKAGE_INFO` and `preflightListingForWix`)
  - `packages/wix-client/package.json` (adding `"@salvage/wix-mock": "workspace:*"` to `devDependencies`) + `pnpm-lock.yaml`
  - `packages/wix-client/src/client.integration.test.ts`
- **Out of Scope:**
  - Dealer Portal UI / server action orchestration (Issue #10)
  - Storefront UI (Issue #11)
  - New external runtime npm dependencies (zero runtime deps beyond `@salvage/types`)
  - Changes to `README.md` (preserve unstaged local user edit)
- **ADR Compliance:**
  - Fully satisfies ADR-0001 through ADR-0007 (especially ADR-0002 offline loopback safety, ADR-0004 `@salvage/types` single source of truth, and ADR-0005 Wix V1/V3 routing + deterministic `skuToWixHandle` idempotency). No new ADR required; `pnpm run check:adr` must continue to pass.

---

## File Map

| File                                                 | Responsibility                                                                         |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `packages/wix-client/src/errors.ts`                  | `WixClientError`, `WixValidationError`, `WixApiError`, `WixNetworkError`               |
| `packages/wix-client/src/mappers.ts`                 | Pure listing → Wix V3/V1 payload mappers and `mapCatalogVersionCodeToMode`             |
| `packages/wix-client/src/mappers.test.ts`            | Unit tests for payload mapping, handle normalization, altText bounds, inventory flags  |
| `packages/wix-client/src/retry.ts`                   | `parseRetryAfterMs`, `computeBackoffDelayMs`, `isRetryableHttpStatus`, retry executor  |
| `packages/wix-client/src/retry.test.ts`              | Deterministic unit tests for `429`/`5xx`/network retries, `Retry-After`, jitter bounds |
| `packages/wix-client/src/client.ts`                  | `createWixClient`, `createWixClientFromEnv`, per-site version cache, V3 & V1 upserts   |
| `packages/wix-client/src/index.ts`                   | Public package exports preserving `WIX_CLIENT_PACKAGE_INFO` & `preflightListingForWix` |
| `packages/wix-client/package.json`                   | Add `@salvage/wix-mock` workspace `devDependency` for integration tests                |
| `packages/wix-client/src/client.integration.test.ts` | Live loopback integration tests against `createWixMockServer()` + transient `5xx` test |

---

## Task 1: Typed Errors, Payload Mappers, and Resilient Retry Engine

**Files:**

- Create: `packages/wix-client/src/errors.ts`
- Create: `packages/wix-client/src/mappers.ts`
- Create: `packages/wix-client/src/retry.ts`
- Create: `packages/wix-client/src/mappers.test.ts`
- Create: `packages/wix-client/src/retry.test.ts`

### Specification

1. **`packages/wix-client/src/errors.ts`:**
   - `WixClientError extends Error` — sets `this.name = new.target.name`.
   - `WixValidationError extends WixClientError`:
     - `readonly errors: readonly ValidationFieldError[]`
     - Formats a concise message listing failing fields (e.g., `"Listing failed Wix sync preflight validation: title, mediaUrls"`).
   - `WixApiError extends WixClientError`:
     - Properties: `readonly status: number`, `readonly code: string`, `readonly retryCount: number`, `readonly method: string`, `readonly path: string`, `readonly retryAfterSeconds: number | null`, `readonly responseBody?: unknown`.
     - Options constructor object for readability and exact typing.
   - `WixNetworkError extends WixClientError`:
     - Properties: `readonly retryCount: number`, `readonly method: string`, `readonly path: string`, `readonly cause?: unknown`.

2. **`packages/wix-client/src/mappers.ts`:**
   - `export interface WixUpsertOptions`:
     - `readonly quantity?: number;` (default `1`; must be a non-negative integer — validated by Zod schema)
     - `readonly visible?: boolean;` (default `true`)
     - `readonly trackQuantity?: boolean;` (default `true`)
   - `buildMediaItems(listing: WixSyncReadyListing)`:
     - Maps each URL to `{ url, altText }` where `altText` is `` `${listing.title} (${index + 1})` `` truncated to `<= 255` characters to satisfy `WixMediaItemSchema`.
   - `export function mapCatalogVersionCodeToMode(catalogVersion: WixCatalogVersionCode): WixCatalogMode`:
     - `"V3_CATALOG"` → `"V3"`, `"V1_CATALOG"` → `"V1"`.
   - `export function mapListingToWixV3Payload(listing: WixSyncReadyListing, options?: WixUpsertOptions): WixV3CreateProductWithInventoryRequest`:
     - `handle: skuToWixHandle(listing.sku)`
     - `productType: "PHYSICAL"`
     - `price: { amount: listing.price.toFixed(2), currency: listing.currency }`
     - `visible: options?.visible ?? true`
     - `media: { items: buildMediaItems(listing) }`
     - `inventory: { trackQuantity: options?.trackQuantity ?? true, quantity, inStock: quantity > 0 }`
     - Validated via `WixV3CreateProductWithInventoryRequestSchema.parse(...)`.
   - `export function mapListingToWixV1ProductPayload(listing: WixSyncReadyListing, options?: WixUpsertOptions): WixV1CreateProductRequest`:
     - `productType: "physical"`, `manageVariants: false`
     - `priceData: { price: listing.price, currency: listing.currency }`
     - `visible: options?.visible ?? true`
     - `media: { items: buildMediaItems(listing) }`
     - Validated via `WixV1CreateProductRequestSchema.parse(...)`.
   - `export function mapListingToWixV1InventoryPayload(options?: WixUpsertOptions): WixV1InventoryUpdateRequest`:
     - `inventoryItem: { trackQuantity: options?.trackQuantity ?? true, quantity, inStock: quantity > 0 }`
     - Validated via `WixV1InventoryUpdateRequestSchema.parse(...)`.

3. **`packages/wix-client/src/retry.ts`:**
   - `export interface WixRetryConfig`:
     - `readonly maxRetries?: number;` (default `3`, non-negative integer)
     - `readonly baseDelayMs?: number;` (default `250`)
     - `readonly maxDelayMs?: number;` (default `5_000`)
     - `readonly jitterRatio?: number;` (default `0.25`, clamped to `[0, 1]`)
     - `readonly respectRetryAfter?: boolean;` (default `true`)
     - `readonly sleep?: (ms: number) => Promise<void>;`
     - `readonly random?: () => number;` (returns `[0, 1)`)
   - `export interface ResolvedWixRetryConfig` with all defaults resolved.
   - `export function resolveRetryConfig(config?: WixRetryConfig): ResolvedWixRetryConfig`
   - `export function isRetryableHttpStatus(status: number): boolean` → `status === 429 || (status >= 500 && status <= 599)`
   - `export function parseRetryAfterMs(headerValue: string | null, nowMs?: number): number | null`:
     - Trims header; if empty returns `null`.
     - If matches `/^\d+$/`: returns `Number.parseInt(trimmed, 10) * 1000`.
     - Otherwise tries `Date.parse(trimmed)`: if finite, returns `Math.max(0, parsedDateMs - nowMs)`; else `null`.
   - `export function computeBackoffDelayMs(attempt: number, config: ResolvedWixRetryConfig, retryAfterMs?: number | null): number`:
     - Exponential base: `const exp = Math.min(config.maxDelayMs, config.baseDelayMs * 2 ** attempt);`
     - Symmetric bounded jitter: `const spread = exp * config.jitterRatio; const jitterOffset = (config.random() * 2 - 1) * spread; const jittered = Math.max(0, Math.min(config.maxDelayMs, Math.round(exp + jitterOffset)));`
     - If `config.respectRetryAfter && retryAfterMs !== undefined && retryAfterMs !== null`: returns `Math.min(config.maxDelayMs, Math.max(jittered, Math.round(retryAfterMs)))`.
     - Otherwise returns `jittered`.
   - `export type RetryAttemptOutcome<T> = { readonly retry: false; readonly value: T } | { readonly retry: true; readonly retryAfterMs: number | null; readonly buildError: (retryCount: number) => Error }`:
     - `export async function executeWithRetry<T>(operation: (attempt: number) => Promise<RetryAttemptOutcome<T>>, config?: WixRetryConfig): Promise<{ readonly value: T; readonly retryCount: number }>`
     - Runs attempts `0..maxRetries`. On `{ retry: false }`, returns `{ value, retryCount: attempt }`. On `{ retry: true }`: if `attempt >= maxRetries`, throws `outcome.buildError(attempt)`; otherwise computes delay, awaits `sleep(delayMs)`, and continues.

### Verification Steps

- [ ] Write `packages/wix-client/src/mappers.test.ts` and `packages/wix-client/src/retry.test.ts` covering all behaviors and edge cases (decimal price formatting, handle normalization, long title altText truncation, `quantity: 0` → `inStock: false`, `parseRetryAfterMs` integer + HTTP-date + invalid inputs, exponential backoff + deterministic jitter, `maxDelayMs` capping, `429`/`5xx` recovery with exact `retryCount`, retry exhaustion).
- [ ] Run `pnpm exec prettier --write packages/wix-client/src/errors.ts packages/wix-client/src/mappers.ts packages/wix-client/src/retry.ts packages/wix-client/src/mappers.test.ts packages/wix-client/src/retry.test.ts`.
- [ ] Run `pnpm --filter @salvage/wix-client test`, `typecheck`, `lint`, `build` and verify all exit `0`.
- [ ] Commit Task 1 files (`feat(wix-client): add typed errors, payload mappers, and retry engine (#8)`).

---

## Task 2: Typed Wix Stores REST Client & Public Package Exports

**Files:**

- Create: `packages/wix-client/src/client.ts`
- Modify: `packages/wix-client/src/index.ts`
- Modify: `packages/wix-client/src/index.test.ts`

### Specification

1. **`packages/wix-client/src/client.ts`:**
   - `export const DEFAULT_WIX_API_BASE_URL = "https://www.wixapis.com";`
   - `export interface WixClientConfig`:
     - `readonly apiKey: string;`
     - `readonly siteId: string;`
     - `readonly accountId: string;`
     - `readonly baseUrl?: string;` (defaults to `DEFAULT_WIX_API_BASE_URL`, trailing slashes trimmed)
     - `readonly timeoutMs?: number;` (default `15_000`)
     - `readonly retry?: WixRetryConfig;`
     - `readonly fetch?: typeof globalThis.fetch;` (defaults to `globalThis.fetch`)
     - `readonly catalogVersionCache?: Map<string, WixCatalogMode>;` (optional shared per-site cache; defaults to a per-client `Map<string, WixCatalogMode>`)
   - `export interface DetectCatalogVersionOptions`:
     - `readonly forceRefresh?: boolean;`
   - `export interface WixUpsertResult`:
     - `readonly catalogVersion: WixCatalogMode;`
     - `readonly created: boolean;`
     - `readonly wixProductId: string;`
     - `readonly handle: WixV3Handle;`
     - `readonly sku: string;`
     - `readonly httpStatus: number;`
     - `readonly retryCount: number;`
     - `readonly product: WixV3ProductWithInventoryResponse["product"] | WixV1ProductResponse["product"];`
     - `readonly inventory: WixV3ProductWithInventoryResponse["inventory"];`
   - `export interface WixClient`:
     - `detectCatalogVersion(options?: DetectCatalogVersionOptions): Promise<WixCatalogMode>;`
     - `clearCatalogVersionCache(): void;`
     - `upsertListing(listing: Listing, options?: WixUpsertOptions): Promise<WixUpsertResult>;`
   - **Config Validation:**
     - `createWixClient(config)` validates non-empty trimmed `apiKey`, `siteId`, `accountId`, and valid `http:`/`https:` `baseUrl` (throws `WixClientError` on invalid config).
   - **HTTP Helper (`requestJson`):**
     - Builds URL `${normalizedBaseUrl}${path}`.
     - Sends headers:
       - `Authorization: Bearer ${apiKey}` (or preserves existing `Bearer ` prefix if caller passed it)
       - `wix-site-id: ${siteId}`
       - `wix-account-id: ${accountId}`
       - `Accept: application/json`
       - `Content-Type: application/json` (when body is provided)
     - Uses `AbortSignal.timeout(timeoutMs)` when `timeoutMs > 0`.
     - Executes via `executeWithRetry`:
       - Catches fetch/network/timeout errors → retries up to `maxRetries`, throwing `WixNetworkError` when exhausted.
       - Parses JSON body safely (falls back to raw text if non-JSON).
       - If `isRetryableHttpStatus(res.status)` (`429` or `5xx`): extracts `Retry-After` via `parseRetryAfterMs`, returns `{ retry: true, retryAfterMs, buildError: (retryCount) => new WixApiError(...) }`.
       - If `!res.ok` and NOT in `allowedStatuses` (e.g., `404` or `409` when explicitly allowed by caller): immediately throws `WixApiError` with `retryCount: attempt` (never retries non-retryable `4xx` like `400`, `401`, `403`, `404`).
       - Otherwise returns `{ status: res.status, data: parsedBody, retryCount }`.
   - **`detectCatalogVersion(options?)`:**
     - Cache key: `${normalizedBaseUrl}::${siteId}`.
     - Returns cached `WixCatalogMode` unless `options?.forceRefresh === true`.
     - Calls `GET /stores/v1/catalog/version`, parses with `WixCatalogVersionResponseSchema.parse(data)`, converts with `mapCatalogVersionCodeToMode`, stores in `catalogVersionCache`, returns mode.
     - `clearCatalogVersionCache()` deletes the client's site key from `catalogVersionCache`.
   - **`upsertListing(listing, options?)`:**
     1. Calls `validateForWixSync(listing)`; if `!preflight.valid`, throws `new WixValidationError(preflight.errors)` before any HTTP call.
     2. Calls `const mode = await detectCatalogVersion()`.
     3. **If `mode === "V3"`:**
        - Maps payload with `mapListingToWixV3Payload(ready, options)`.
        - Calls `POST /stores/v3/products/with-inventory` with `allowedStatuses: [409]`.
        - If status is `409` (conflict fallback for strict real Wix V3 APIs): calls `PATCH /stores/v3/products/by-handle/${encodeURIComponent(payload.product.handle)}` with the same payload, accumulating `retryCount`.
        - Parses response with `WixV3ProductWithInventoryResponseSchema.parse(...)`.
        - Returns `WixUpsertResult` (`catalogVersion: "V3"`, `created: status === 201`, `wixProductId: parsed.product.id`, `handle: parsed.product.handle`, `sku: parsed.product.sku`, `httpStatus`, `retryCount`, `product: parsed.product`, `inventory: parsed.inventory`).
     4. **If `mode === "V1"`:**
        - Maps `productPayload = mapListingToWixV1ProductPayload(ready, options)` and `inventoryPayload = mapListingToWixV1InventoryPayload(options)`.
        - Looks up existing product via `GET /stores/v1/products/by-sku/${encodeURIComponent(ready.sku)}` with `allowedStatuses: [404]`.
        - If `200`: parses `WixV1ProductResponseSchema`, then calls `PATCH /stores/v1/products/${encodeURIComponent(existing.product.id)}` (`created = false`).
        - If `404`: calls `POST /stores/v1/products` (`created = status === 201`).
        - Parses product response with `WixV1ProductResponseSchema.parse(...)`.
        - Calls `PATCH /stores/v2/inventoryItems/${encodeURIComponent(productResponse.product.id)}` with `inventoryPayload` and parses `WixV1InventoryUpdateResponseSchema.parse(...)`.
        - Accumulates `retryCount` across lookup + product write + inventory write.
        - Returns `WixUpsertResult` (`catalogVersion: "V1"`, `created`, `wixProductId: productResponse.product.id`, `handle: skuToWixHandle(ready.sku)`, `sku: productResponse.product.sku`, `httpStatus`, `retryCount`, `product: productResponse.product`, `inventory: inventoryResponse.inventoryItem`).
   - **`createWixClientFromEnv(env = process.env, overrides = {})`:**
     - Reads `WIX_API_KEY`, `WIX_SITE_ID`, `WIX_ACCOUNT_ID`, and optional `WIX_API_BASE_URL` (defaulting to `DEFAULT_WIX_API_BASE_URL`), merges `overrides`, and delegates to `createWixClient(...)`.

2. **`packages/wix-client/src/index.ts`:**
   - Preserve `WIX_CLIENT_PACKAGE_INFO` and `preflightListingForWix` (imported by `apps/dealer-portal` and validated by ADR-0004).
   - Export `WixClientContract` as an alias/super-interface of `WixClient` (`detectCatalogVersion` and `upsertListing`).
   - Re-export all public APIs from `./errors.js`, `./mappers.js`, `./retry.js`, and `./client.js`.

3. **`packages/wix-client/src/index.test.ts`:**
   - Keep package info assertion and add quick smoke tests for `preflightListingForWix` and `createWixClientFromEnv` missing-env validation.

### Verification Steps

- [ ] Run `pnpm exec prettier --write packages/wix-client/src/client.ts packages/wix-client/src/index.ts packages/wix-client/src/index.test.ts`.
- [ ] Run `pnpm --filter @salvage/wix-client typecheck`, `lint`, `build`, `test` and verify `pnpm run check:adr` exits `0`.
- [ ] Commit Task 2 files (`feat(wix-client): implement catalog-aware Wix ingestion client (#8)`).

---

## Task 3: Wire `@salvage/wix-mock` DevDependency, Integration Tests, and Full Monorepo Verification

**Files:**

- Modify: `packages/wix-client/package.json`
- Modify: `pnpm-lock.yaml` (via `pnpm install`)
- Create: `packages/wix-client/src/client.integration.test.ts`

### Specification

1. **Workspace DevDependency (`packages/wix-client/package.json`):**
   - Add:

     ```json
     "devDependencies": {
       "@salvage/wix-mock": "workspace:*"
     }
     ```

   - Run `pnpm install` to synchronize `pnpm-lock.yaml`, then verify `pnpm install --frozen-lockfile` exits `0`.

2. **Integration Tests (`packages/wix-client/src/client.integration.test.ts`):**
   - Spins up `createWixMockServer({ mode: "V3", expectedApiKey: "test-wix-key", expectedSiteId: "site-salvage-1", expectedAccountId: "acct-salvage-1" })` on `127.0.0.1:0` in `beforeAll`, resets state/config in `beforeEach`, stops cleanly in `afterAll`.
   - Uses `sleep: async (ms) => { sleepCalls.push(ms); }` in retry config so tests run deterministically in milliseconds while asserting exact backoff/Retry-After durations.
   - Required test scenarios:
     1. **Catalog version detection & per-site caching:**
        - First `detectCatalogVersion()` hits `/stores/v1/catalog/version` (`requestCount === 1`) and returns `"V3"`.
        - Second `detectCatalogVersion()` returns cached `"V3"` without incrementing `requestCount` (still `1`).
        - After switching mock to `"V1"`, `detectCatalogVersion({ forceRefresh: true })` (and `clearCatalogVersionCache()`) detects `"V1"`.
     2. **V3 mode create & idempotent duplicate re-sync with paired inventory:**
        - First `upsertListing(listing)` creates product (`catalogVersion: "V3"`, `created: true`, `httpStatus: 201`, `handle: skuToWixHandle(listing.sku)`, `inventory.quantity === 1`, `inventory.inStock === true`).
        - Second `upsertListing({ ...listing, title: "Updated ...", price: 1450 }, { quantity: 3 })` updates the existing product (`created: false`, `httpStatus: 200`, identical `wixProductId`, `inventory.quantity === 3`).
        - Asserts mock store has exactly `1` product and `1` paired inventory item (`products.length === 1`, `inventoryItems.length === 1`).
     3. **V1 mode create, inventory sync, & idempotent duplicate re-sync:**
        - Configures mock to `mode: "V1"`.
        - First `upsertListing(listing)` creates V1 product and updates V2 inventory (`catalogVersion: "V1"`, `created: true`, `inventory.quantity === 1`, `inventory.inStock === true`).
        - Re-syncing the same SKU updates the existing V1 product via `PATCH /stores/v1/products/:id` and updates inventory without creating duplicate products (`created: false`, identical `wixProductId`, `products.length === 1`, `inventoryItems.length === 1`).
     4. **HTTP `429` throttling automatic recovery:**
        - Configures mock with `throttle429Count: 2, retryAfterSeconds: 1`.
        - Calls `upsertListing(listing)` and verifies it succeeds automatically with `retryCount === 2`, paired inventory recorded in mock store, `remaining429Count === 0`, and recorded `sleep` delays honored `>= 1000`ms.
     5. **Retry exhaustion (`429`), non-retryable auth (`401`), and preflight validation fail-fast:**
        - `throttle429Count: 5` with `maxRetries: 2` rejects with `WixApiError` (`status: 429`, `retryCount: 2`).
        - Wrong `apiKey` rejects immediately with `WixApiError` (`status: 401`, `retryCount: 0`, zero sleep calls).
        - Listing missing media URLs rejects with `WixValidationError` before hitting HTTP (`requestCount === 0`).
     6. **Transient `5xx` HTTP recovery:**
        - Spins up an ephemeral local `node:http` server on `127.0.0.1:0` that returns HTTP `503` twice then `200` with `WixCatalogVersionResponse` (or V3 response), verifying `detectCatalogVersion()` / `upsertListing()` recovers automatically with `retryCount === 2` and exponential backoff delays recorded.

### Verification Steps

- [ ] Run `pnpm exec prettier --write packages/wix-client/package.json packages/wix-client/src/client.integration.test.ts`.
- [ ] Run full monorepo verification suite:
  - `pnpm install --frozen-lockfile`
  - `pnpm run check:adr`
  - `pnpm run build`
  - `pnpm run typecheck`
  - `pnpm run lint`
  - `pnpm run test`
- [ ] Verify `git status -sb` shows only clean commits (plus untouched unstaged `README.md`).
- [ ] Commit Task 3 files (`test(wix-client): add wix-mock integration tests for V1/V3, caching, 429, and 5xx (#8)`).
