# Wix Mock Server (`packages/wix-mock`, Issue #7) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a lightweight, zero-extra-dependency, deterministic HTTP mock server in `@salvage/wix-mock` (`packages/wix-mock`) emulating Wix Stores Catalog Versioning, Catalog V1 (`products` + `inventoryItems`), Catalog V3 (`Create Product With Inventory`, lookup/update by `handle`), auth header checks, V1/V3 `403` mismatch errors, and controllable `429 Too Many Requests` rate limiting, runnable both programmatically in tests and as a standalone local process.

**Architecture:** Implement the mock server on Node's built-in `node:http` module using Zod schemas exclusively from `@salvage/types` so request/response contracts stay strictly type-safe with zero additional npm dependencies. Separate pure in-memory state (`store.ts`), HTTP routing/auth/throttling (`router.ts`), programmatic server lifecycle (`server.ts`), and standalone process CLI (`cli.ts`, defaulting to `127.0.0.1:4010` matching `.env.example`).

**Tech Stack:** Node.js 20+ built-in `node:http` & `node:crypto`, `@salvage/types` (Zod v4 DTO schemas), TypeScript 5.9 (strict ESM), Vitest 4, Turborepo, pnpm workspaces.

## Global Constraints

- From Issue #7: Implement in-memory HTTP server with configurable catalog mode (`V1` or `V3`).
- From Issue #7: Emulate the Wix Catalog Versioning endpoint (`GET /stores/v1/catalog/version`) returning the configured site catalog version (`V1_CATALOG` or `V3_CATALOG`).
- From Issue #7: Emulate Catalog V3 endpoints (`POST /stores/v3/products/with-inventory`, `GET /stores/v3/products/by-handle/:handle`, `PATCH /stores/v3/products/by-handle/:handle`) and Catalog V1 endpoints (`POST /stores/v1/products`, `GET /stores/v1/products/by-sku/:sku`, `PATCH /stores/v1/products/:productId`, `PATCH /stores/v2/inventoryItems/:productId`).
- From Issue #7: Enforce header checks (`Authorization`, `wix-site-id`, `wix-account-id`) and return `403` when V3 endpoints are called while configured in `V1` mode (and symmetrically when V1 endpoints are called in `V3` mode).
- From Issue #7: Add admin control endpoints (`GET /__admin/state`, `POST /__admin/config`, `POST /__admin/reset`) and programmatic configuration flags to simulate `429 Too Many Requests` for `N` consecutive requests and inspect stored mock state.
- From Issue #7 Acceptance Criteria: Mock server starts programmatically in tests (`port: 0` ephemeral loopback) and as a standalone local process (`pnpm --filter @salvage/wix-mock start`, defaulting to `127.0.0.1:4010`).
- From Issue #7 Acceptance Criteria: Integration tests verify V1/V3 version mismatch `403`s, idempotent `handle` upserts, inventory creation, and `429` throttling simulation.
- From ADR-0001 / ADR-0004 / ADR-0005: Zero new runtime dependencies; import all Wix DTO schemas & types exclusively from `@salvage/types`; strict TypeScript with zero `any`; explicit `.js` relative ESM imports; keep `WIX_MOCK_PACKAGE_INFO` and `WixMockServerContract` exported from `packages/wix-mock/src/index.ts`.
- From ADR-0002: Bind to `127.0.0.1` loopback by default so all integration tests pass with the offline network guard enabled.
- Git hygiene: Work on branch `feat/issue-7-wix-mock-server`; stage only files touched by each task (do not touch, revert, or stage unrelated unstaged edits such as `README.md`).

---

## File Structure

| File                                               | Responsibility                                                                                                                                                                                                                                                                               |
| -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/wix-mock/src/store.ts`                   | Deterministic in-memory `WixMockStore` managing catalog mode (`V1`\|`V3`), products, paired inventory records, `429` throttle countdown, auth expectations, state snapshots, and `reset()`.                                                                                                  |
| `packages/wix-mock/src/store.test.ts`              | Unit tests for `WixMockStore` covering mode switching, V1/V3 upsert idempotency, inventory pairing, `429` countdown consumption, and state reset.                                                                                                                                            |
| `packages/wix-mock/src/router.ts`                  | Pure HTTP handler (`createWixMockRequestHandler(store)`) handling JSON body parsing, auth header enforcement (`401`), `429` throttling with `Retry-After`, V1/V3 version guards (`403`), `/stores/*` routes, `/health`, and `/__admin/*` routes.                                             |
| `packages/wix-mock/src/server.ts`                  | Programmatic server wrapper (`createWixMockServer(options?)`) managing `node:http` lifecycle (`start`, `stop`, `getBaseUrl`, `getState`, `configure`, `reset`).                                                                                                                              |
| `packages/wix-mock/src/cli.ts`                     | Standalone local process entrypoint reading `WIX_MOCK_HOST`, `WIX_MOCK_PORT`, `WIX_MOCK_CATALOG_MODE`, and `WIX_MOCK_THROTTLE_429_COUNT` with graceful shutdown.                                                                                                                             |
| `packages/wix-mock/src/index.ts`                   | Barrel exporting `WIX_MOCK_PACKAGE_INFO`, `WixMockServerContract`, `WixMockStore`, `createWixMockRequestHandler`, and `createWixMockServer`.                                                                                                                                                 |
| `packages/wix-mock/src/server.integration.test.ts` | End-to-end HTTP integration tests against a live loopback server covering auth headers, Catalog Versioning, V1/V3 `403` mismatches, idempotent V3 `handle` upserts + inventory, V1 product + inventory updates, `429` consecutive throttling + recovery, and `/__admin/*` control endpoints. |
| `packages/wix-mock/package.json`                   | Adds `"start": "pnpm --filter @salvage/wix-mock... build && node dist/cli.js"`.                                                                                                                                                                                                              |
| `package.json`                                     | Adds root convenience script `"wix-mock:start": "pnpm --filter @salvage/wix-mock start"`.                                                                                                                                                                                                    |

---

### Task 1: Deterministic In-Memory Store & Unit Tests (`store.ts`, `store.test.ts`)

**Files:**

- Create: `packages/wix-mock/src/store.ts`
- Test: `packages/wix-mock/src/store.test.ts`

**Interfaces:**

- Consumes: `@salvage/types` (`WixCatalogMode`, `WixCatalogVersionResponse`, `WixV1CreateProductRequest`, `WixV1ProductResponse`, `WixV1InventoryUpdateRequest`, `WixV1InventoryUpdateResponse`, `WixV3CreateProductWithInventoryRequest`, `WixV3ProductWithInventoryResponse`).
- Produces:
  - `WixMockStoreOptions`, `WixMockAdminConfigPatch`, `StoredWixProduct`, `StoredWixInventory`, `WixMockStateSnapshot`
  - `WixMockStore` class with `getCatalogVersion()`, `getMode()`, `configure(patch)`, `reset()`, `consumeThrottle429()`, `upsertV3ProductWithInventory(req)`, `getV3ProductByHandle(handle)`, `updateV3ProductByHandle(handle, req)`, `createOrUpdateV1Product(req)`, `getV1ProductBySku(sku)`, `updateV1Product(productId, req)`, `updateV1Inventory(productId, req)`, `getState()`.

- [ ] **Step 1: Write the failing unit tests for `WixMockStore`**

Create `packages/wix-mock/src/store.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { WixMockStore } from "./store.js";

const SAMPLE_V3_REQUEST = {
  product: {
    name: "Victorian Mahogany Side Chair",
    handle: "slv-1890-chair-001",
    productType: "PHYSICAL" as const,
    description: "Carved 19th-century mahogany side chair.",
    sku: "SLV-1890-CHAIR-001",
    price: { amount: "485.00", currency: "USD" },
    visible: true,
    media: { items: [{ url: "https://images.salvagehub.example/chair.jpg" }] },
  },
  inventory: {
    trackQuantity: true,
    quantity: 1,
    inStock: true,
  },
};

const SAMPLE_V1_REQUEST = {
  product: {
    name: "Art Deco Brass Desk Lamp",
    productType: "physical" as const,
    priceData: { price: 320, currency: "USD" },
    description: "Hammered brass desk lamp.",
    sku: "SLV-1925-LAMP-002",
    visible: true,
    manageVariants: false as const,
  },
};

describe("WixMockStore", () => {
  it("reports catalog version matching configured V1 or V3 mode", () => {
    const store = new WixMockStore({ mode: "V3" });
    expect(store.getCatalogVersion()).toEqual({ catalogVersion: "V3_CATALOG" });

    store.configure({ mode: "V1" });
    expect(store.getCatalogVersion()).toEqual({ catalogVersion: "V1_CATALOG" });
  });

  it("performs idempotent V3 upserts by handle and pairs inventory records", () => {
    const store = new WixMockStore({ mode: "V3" });

    const created = store.upsertV3ProductWithInventory(SAMPLE_V3_REQUEST);
    expect(created.created).toBe(true);
    expect(created.response.product.handle).toBe("slv-1890-chair-001");
    expect(created.response.inventory.productId).toBe(created.response.product.id);
    expect(created.response.inventory.quantity).toBe(1);

    const updated = store.upsertV3ProductWithInventory({
      ...SAMPLE_V3_REQUEST,
      product: { ...SAMPLE_V3_REQUEST.product, name: "Victorian Mahogany Chair (Updated)" },
      inventory: { trackQuantity: true, quantity: 2, inStock: true },
    });

    expect(updated.created).toBe(false);
    expect(updated.response.product.id).toBe(created.response.product.id);
    expect(updated.response.inventory.id).toBe(created.response.inventory.id);
    expect(updated.response.product.name).toBe("Victorian Mahogany Chair (Updated)");
    expect(updated.response.inventory.quantity).toBe(2);
    expect(store.getState().products).toHaveLength(1);
    expect(store.getState().inventoryItems).toHaveLength(1);
  });

  it("creates V1 products and pairs V1 inventory updates", () => {
    const store = new WixMockStore({ mode: "V1" });
    const created = store.createOrUpdateV1Product(SAMPLE_V1_REQUEST);
    expect(created.created).toBe(true);

    const productId = created.response.product.id;
    const inv = store.updateV1Inventory(productId, {
      inventoryItem: { trackQuantity: true, quantity: 3, inStock: true },
    });
    expect(inv?.inventoryItem.productId).toBe(productId);
    expect(inv?.inventoryItem.quantity).toBe(3);

    expect(
      store.updateV1Inventory("missing-product-id", {
        inventoryItem: { trackQuantity: true, quantity: 1, inStock: true },
      }),
    ).toBeNull();
  });

  it("decrements 429 throttle countdown for N consecutive requests and clears on reset", () => {
    const store = new WixMockStore({ throttle429Count: 2, retryAfterSeconds: 3 });

    expect(store.consumeThrottle429()).toEqual({ throttled: true, retryAfterSeconds: 3 });
    expect(store.consumeThrottle429()).toEqual({ throttled: true, retryAfterSeconds: 3 });
    expect(store.consumeThrottle429()).toEqual({ throttled: false, retryAfterSeconds: 3 });

    store.upsertV3ProductWithInventory(SAMPLE_V3_REQUEST);
    store.configure({ throttle429Count: 5 });
    store.reset();

    const state = store.getState();
    expect(state.products).toHaveLength(0);
    expect(state.inventoryItems).toHaveLength(0);
    expect(state.remaining429Count).toBe(0);
    expect(state.requestCount).toBe(0);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @salvage/wix-mock test`
Expected: FAIL (`Failed to resolve import "./store.js"`).

- [ ] **Step 3: Implement `packages/wix-mock/src/store.ts`**

Create `packages/wix-mock/src/store.ts`:

```ts
import {
  WixCatalogVersionResponseSchema,
  WixV1InventoryUpdateResponseSchema,
  WixV1ProductResponseSchema,
  WixV3ProductWithInventoryResponseSchema,
  skuToWixHandle,
  type WixCatalogMode,
  type WixCatalogVersionResponse,
  type WixV1CreateProductRequest,
  type WixV1InventoryUpdateRequest,
  type WixV1InventoryUpdateResponse,
  type WixV1ProductResponse,
  type WixV3CreateProductWithInventoryRequest,
  type WixV3ProductWithInventoryResponse,
} from "@salvage/types";

export interface WixMockStoreOptions {
  readonly mode?: WixCatalogMode;
  readonly throttle429Count?: number;
  readonly retryAfterSeconds?: number;
  readonly expectedApiKey?: string | null;
  readonly expectedSiteId?: string | null;
  readonly expectedAccountId?: string | null;
}

export interface WixMockAdminConfigPatch {
  readonly mode?: WixCatalogMode;
  readonly throttle429Count?: number;
  readonly retryAfterSeconds?: number;
  readonly expectedApiKey?: string | null;
  readonly expectedSiteId?: string | null;
  readonly expectedAccountId?: string | null;
}

export interface StoredWixProduct {
  readonly id: string;
  readonly catalogVersion: WixCatalogMode;
  readonly name: string;
  readonly handle: string;
  readonly sku: string;
  readonly description: string;
  readonly price: number;
  readonly currency: string;
  readonly visible: boolean;
  readonly updatedAt: string;
}

export interface StoredWixInventory {
  readonly id: string;
  readonly productId: string;
  readonly trackQuantity: boolean;
  readonly quantity: number;
  readonly inStock: boolean;
}

export interface WixMockStateSnapshot {
  readonly mode: WixCatalogMode;
  readonly remaining429Count: number;
  readonly retryAfterSeconds: number;
  readonly requestCount: number;
  readonly products: readonly StoredWixProduct[];
  readonly inventoryItems: readonly StoredWixInventory[];
}

export class WixMockStore {
  private mode: WixCatalogMode;
  private remaining429Count: number;
  private retryAfterSeconds: number;
  private expectedApiKey: string | null;
  private expectedSiteId: string | null;
  private expectedAccountId: string | null;
  private requestCount = 0;
  private sequence = 0;

  private readonly productsById = new Map<string, StoredWixProduct>();
  private readonly productIdByHandle = new Map<string, string>();
  private readonly productIdBySku = new Map<string, string>();
  private readonly inventoryByProductId = new Map<string, StoredWixInventory>();

  constructor(options: WixMockStoreOptions = {}) {
    this.mode = options.mode ?? "V3";
    this.remaining429Count = Math.max(0, options.throttle429Count ?? 0);
    this.retryAfterSeconds = Math.max(1, options.retryAfterSeconds ?? 1);
    this.expectedApiKey = options.expectedApiKey ?? null;
    this.expectedSiteId = options.expectedSiteId ?? null;
    this.expectedAccountId = options.expectedAccountId ?? null;
  }

  getMode(): WixCatalogMode {
    return this.mode;
  }

  getCatalogVersion(): WixCatalogVersionResponse {
    return WixCatalogVersionResponseSchema.parse({
      catalogVersion: this.mode === "V3" ? "V3_CATALOG" : "V1_CATALOG",
    });
  }

  getExpectedAuth(): {
    readonly apiKey: string | null;
    readonly siteId: string | null;
    readonly accountId: string | null;
  } {
    return {
      apiKey: this.expectedApiKey,
      siteId: this.expectedSiteId,
      accountId: this.expectedAccountId,
    };
  }

  configure(patch: WixMockAdminConfigPatch): WixMockStateSnapshot {
    if (patch.mode !== undefined) {
      this.mode = patch.mode;
    }
    if (patch.throttle429Count !== undefined) {
      this.remaining429Count = Math.max(0, patch.throttle429Count);
    }
    if (patch.retryAfterSeconds !== undefined) {
      this.retryAfterSeconds = Math.max(1, patch.retryAfterSeconds);
    }
    if (patch.expectedApiKey !== undefined) {
      this.expectedApiKey = patch.expectedApiKey;
    }
    if (patch.expectedSiteId !== undefined) {
      this.expectedSiteId = patch.expectedSiteId;
    }
    if (patch.expectedAccountId !== undefined) {
      this.expectedAccountId = patch.expectedAccountId;
    }
    return this.getState();
  }

  reset(): WixMockStateSnapshot {
    this.productsById.clear();
    this.productIdByHandle.clear();
    this.productIdBySku.clear();
    this.inventoryByProductId.clear();
    this.remaining429Count = 0;
    this.requestCount = 0;
    this.sequence = 0;
    return this.getState();
  }

  recordRequest(): void {
    this.requestCount += 1;
  }

  consumeThrottle429(): { readonly throttled: boolean; readonly retryAfterSeconds: number } {
    if (this.remaining429Count > 0) {
      this.remaining429Count -= 1;
      return { throttled: true, retryAfterSeconds: this.retryAfterSeconds };
    }
    return { throttled: false, retryAfterSeconds: this.retryAfterSeconds };
  }

  private nextId(prefix: string): string {
    this.sequence += 1;
    return `${prefix}-${String(this.sequence).padStart(4, "0")}`;
  }

  upsertV3ProductWithInventory(request: WixV3CreateProductWithInventoryRequest): {
    readonly created: boolean;
    readonly response: WixV3ProductWithInventoryResponse;
  } {
    const existingId = this.productIdByHandle.get(request.product.handle);
    const productId = existingId ?? this.nextId("wix-v3-prod");
    const existingInventory = existingId ? this.inventoryByProductId.get(existingId) : undefined;
    const inventoryId = existingInventory?.id ?? this.nextId("wix-v3-inv");
    const now = new Date().toISOString();

    const storedProduct: StoredWixProduct = {
      id: productId,
      catalogVersion: "V3",
      name: request.product.name,
      handle: request.product.handle,
      sku: request.product.sku,
      description: request.product.description,
      price: Number(request.product.price.amount),
      currency: request.product.price.currency,
      visible: request.product.visible,
      updatedAt: now,
    };

    const storedInventory: StoredWixInventory = {
      id: inventoryId,
      productId,
      trackQuantity: request.inventory.trackQuantity,
      quantity: request.inventory.quantity,
      inStock: request.inventory.inStock,
    };

    this.productsById.set(productId, storedProduct);
    this.productIdByHandle.set(storedProduct.handle, productId);
    this.productIdBySku.set(storedProduct.sku, productId);
    this.inventoryByProductId.set(productId, storedInventory);

    return {
      created: existingId === undefined,
      response: this.toV3Response(storedProduct, storedInventory),
    };
  }

  getV3ProductByHandle(handle: string): WixV3ProductWithInventoryResponse | null {
    const productId = this.productIdByHandle.get(handle);
    if (!productId) {
      return null;
    }
    const product = this.productsById.get(productId);
    const inventory = this.inventoryByProductId.get(productId);
    if (!product || !inventory) {
      return null;
    }
    return this.toV3Response(product, inventory);
  }

  updateV3ProductByHandle(
    handle: string,
    request: WixV3CreateProductWithInventoryRequest,
  ): WixV3ProductWithInventoryResponse | null {
    const existingId = this.productIdByHandle.get(handle);
    if (!existingId) {
      return null;
    }

    const updated = this.upsertV3ProductWithInventory({
      ...request,
      product: { ...request.product, handle },
    });
    return updated.response;
  }

  createOrUpdateV1Product(request: WixV1CreateProductRequest): {
    readonly created: boolean;
    readonly response: WixV1ProductResponse;
  } {
    const existingId = this.productIdBySku.get(request.product.sku);
    const productId = existingId ?? this.nextId("wix-v1-prod");
    const now = new Date().toISOString();

    const storedProduct: StoredWixProduct = {
      id: productId,
      catalogVersion: "V1",
      name: request.product.name,
      handle: skuToWixHandle(request.product.sku),
      sku: request.product.sku,
      description: request.product.description,
      price: request.product.priceData.price,
      currency: request.product.priceData.currency,
      visible: request.product.visible,
      updatedAt: now,
    };

    this.productsById.set(productId, storedProduct);
    this.productIdBySku.set(storedProduct.sku, productId);
    this.productIdByHandle.set(storedProduct.handle, productId);

    return {
      created: existingId === undefined,
      response: this.toV1ProductResponse(storedProduct),
    };
  }

  getV1ProductBySku(sku: string): WixV1ProductResponse | null {
    const productId = this.productIdBySku.get(sku);
    if (!productId) {
      return null;
    }
    const product = this.productsById.get(productId);
    return product ? this.toV1ProductResponse(product) : null;
  }

  updateV1Product(
    productId: string,
    request: WixV1CreateProductRequest,
  ): WixV1ProductResponse | null {
    const existing = this.productsById.get(productId);
    if (!existing) {
      return null;
    }

    const now = new Date().toISOString();
    const updatedProduct: StoredWixProduct = {
      id: productId,
      catalogVersion: "V1",
      name: request.product.name,
      handle: skuToWixHandle(request.product.sku),
      sku: request.product.sku,
      description: request.product.description,
      price: request.product.priceData.price,
      currency: request.product.priceData.currency,
      visible: request.product.visible,
      updatedAt: now,
    };

    if (existing.sku !== updatedProduct.sku) {
      this.productIdBySku.delete(existing.sku);
    }
    if (existing.handle !== updatedProduct.handle) {
      this.productIdByHandle.delete(existing.handle);
    }

    this.productsById.set(productId, updatedProduct);
    this.productIdBySku.set(updatedProduct.sku, productId);
    this.productIdByHandle.set(updatedProduct.handle, productId);

    return this.toV1ProductResponse(updatedProduct);
  }

  updateV1Inventory(
    productId: string,
    request: WixV1InventoryUpdateRequest,
  ): WixV1InventoryUpdateResponse | null {
    if (!this.productsById.has(productId)) {
      return null;
    }

    const existing = this.inventoryByProductId.get(productId);
    const inventoryId = existing?.id ?? this.nextId("wix-v1-inv");
    const storedInventory: StoredWixInventory = {
      id: inventoryId,
      productId,
      trackQuantity: request.inventoryItem.trackQuantity,
      quantity: request.inventoryItem.quantity,
      inStock: request.inventoryItem.inStock,
    };

    this.inventoryByProductId.set(productId, storedInventory);

    return WixV1InventoryUpdateResponseSchema.parse({
      inventoryItem: storedInventory,
    });
  }

  getState(): WixMockStateSnapshot {
    return {
      mode: this.mode,
      remaining429Count: this.remaining429Count,
      retryAfterSeconds: this.retryAfterSeconds,
      requestCount: this.requestCount,
      products: [...this.productsById.values()],
      inventoryItems: [...this.inventoryByProductId.values()],
    };
  }

  private toV1ProductResponse(product: StoredWixProduct): WixV1ProductResponse {
    return WixV1ProductResponseSchema.parse({
      product: {
        id: product.id,
        name: product.name,
        sku: product.sku,
        priceData: {
          price: product.price,
          currency: product.currency,
        },
        visible: product.visible,
        lastUpdated: product.updatedAt,
      },
    });
  }

  private toV3Response(
    product: StoredWixProduct,
    inventory: StoredWixInventory,
  ): WixV3ProductWithInventoryResponse {
    return WixV3ProductWithInventoryResponseSchema.parse({
      product: {
        id: product.id,
        name: product.name,
        handle: product.handle,
        sku: product.sku,
        visible: product.visible,
        updatedDate: product.updatedAt,
      },
      inventory,
    });
  }
}
```

- [ ] **Step 4: Run tests, typecheck, and lint**

Run:

```bash
pnpm exec prettier --write packages/wix-mock/src/store.ts packages/wix-mock/src/store.test.ts
pnpm --filter @salvage/wix-mock test
pnpm --filter @salvage/wix-mock typecheck
pnpm --filter @salvage/wix-mock lint
```

Expected: `store.test.ts` (`4` tests) + `index.test.ts` (`1` test) pass; `typecheck` & `lint` exit `0`.

- [ ] **Step 5: Commit**

```bash
git add packages/wix-mock/src/store.ts packages/wix-mock/src/store.test.ts
git commit -m "feat(wix-mock): implement deterministic in-memory Wix mock store (#7)"
```

---

### Task 2: HTTP Router, Server Lifecycle, Standalone CLI & Barrel Exports (`router.ts`, `server.ts`, `cli.ts`, `index.ts`)

**Files:**

- Create: `packages/wix-mock/src/router.ts`
- Create: `packages/wix-mock/src/server.ts`
- Create: `packages/wix-mock/src/cli.ts`
- Modify: `packages/wix-mock/src/index.ts`
- Modify: `packages/wix-mock/package.json`
- Modify: `package.json`

**Interfaces:**

- Consumes: `WixMockStore` from `./store.js` (Task 1); Zod schemas from `@salvage/types` (`WixCatalogModeSchema`, `WixV1CreateProductRequestSchema`, `WixV1InventoryUpdateRequestSchema`, `WixV3CreateProductWithInventoryRequestSchema`).
- Produces:
  - `createWixMockRequestHandler(store: WixMockStore): (req: IncomingMessage, res: ServerResponse) => Promise<void>`
  - `WixMockServerHandle` & `createWixMockServer(options?: WixMockServerOptions): WixMockServerHandle`
  - Standalone CLI `packages/wix-mock/src/cli.ts` (`pnpm --filter @salvage/wix-mock start`, root `pnpm run wix-mock:start`)

- [ ] **Step 1: Implement `packages/wix-mock/src/router.ts`**

Create `packages/wix-mock/src/router.ts`:

```ts
import type { IncomingMessage, ServerResponse } from "node:http";
import {
  WixCatalogModeSchema,
  WixV1CreateProductRequestSchema,
  WixV1InventoryUpdateRequestSchema,
  WixV3CreateProductWithInventoryRequestSchema,
  formatZodErrors,
} from "@salvage/types";
import type { WixMockAdminConfigPatch, WixMockStore } from "./store.js";

const MAX_BODY_BYTES = 1_048_576;

function sendJson(
  res: ServerResponse,
  statusCode: number,
  body: unknown,
  extraHeaders: Record<string, string> = {},
): void {
  const payload = JSON.stringify(body);
  res.writeHead(statusCode, {
    "content-type": "application/json; charset=utf-8",
    "content-length": String(Buffer.byteLength(payload)),
    ...extraHeaders,
  });
  res.end(payload);
}

async function readJsonBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let totalBytes = 0;

  for await (const chunk of req) {
    const buffer = typeof chunk === "string" ? Buffer.from(chunk) : (chunk as Buffer);
    totalBytes += buffer.length;
    if (totalBytes > MAX_BODY_BYTES) {
      throw new Error("PAYLOAD_TOO_LARGE");
    }
    chunks.push(buffer);
  }

  const raw = Buffer.concat(chunks).toString("utf8").trim();
  if (!raw) {
    return {};
  }
  return JSON.parse(raw) as unknown;
}

function getHeaderValue(req: IncomingMessage, name: string): string {
  const raw = req.headers[name.toLowerCase()];
  if (Array.isArray(raw)) {
    return (raw[0] ?? "").trim();
  }
  return typeof raw === "string" ? raw.trim() : "";
}

function validateWixHeaders(req: IncomingMessage, store: WixMockStore): string | null {
  const authorization = getHeaderValue(req, "authorization");
  const siteId = getHeaderValue(req, "wix-site-id");
  const accountId = getHeaderValue(req, "wix-account-id");

  const missing: string[] = [];
  if (!authorization) missing.push("Authorization");
  if (!siteId) missing.push("wix-site-id");
  if (!accountId) missing.push("wix-account-id");

  if (missing.length > 0) {
    return `Missing required Wix header(s): ${missing.join(", ")}`;
  }

  const expected = store.getExpectedAuth();
  if (expected.apiKey) {
    const normalizedAuth = authorization.replace(/^Bearer\s+/i, "").trim();
    if (normalizedAuth !== expected.apiKey && authorization !== expected.apiKey) {
      return "Invalid Authorization header";
    }
  }
  if (expected.siteId && siteId !== expected.siteId) {
    return "Invalid wix-site-id header";
  }
  if (expected.accountId && accountId !== expected.accountId) {
    return "Invalid wix-account-id header";
  }

  return null;
}

function parseAdminConfigPatch(body: unknown): {
  readonly ok: boolean;
  readonly patch?: WixMockAdminConfigPatch;
  readonly error?: string;
} {
  if (typeof body !== "object" || body === null) {
    return { ok: false, error: "Request body must be a JSON object" };
  }

  const record = body as Record<string, unknown>;
  let mode: WixMockAdminConfigPatch["mode"];
  if (record.mode !== undefined) {
    const parsedMode = WixCatalogModeSchema.safeParse(record.mode);
    if (!parsedMode.success) {
      return { ok: false, error: 'mode must be "V1" or "V3"' };
    }
    mode = parsedMode.data;
  }

  let throttle429Count: number | undefined;
  if (record.throttle429Count !== undefined) {
    if (
      typeof record.throttle429Count !== "number" ||
      !Number.isInteger(record.throttle429Count) ||
      record.throttle429Count < 0
    ) {
      return { ok: false, error: "throttle429Count must be a non-negative integer" };
    }
    throttle429Count = record.throttle429Count;
  }

  let retryAfterSeconds: number | undefined;
  if (record.retryAfterSeconds !== undefined) {
    if (
      typeof record.retryAfterSeconds !== "number" ||
      !Number.isInteger(record.retryAfterSeconds) ||
      record.retryAfterSeconds < 1
    ) {
      return { ok: false, error: "retryAfterSeconds must be an integer >= 1" };
    }
    retryAfterSeconds = record.retryAfterSeconds;
  }

  const readNullableString = (key: string): string | null | undefined => {
    const val = record[key];
    if (val === undefined) return undefined;
    if (val === null) return null;
    if (typeof val === "string") return val;
    throw new Error(`${key} must be a string or null`);
  };

  try {
    return {
      ok: true,
      patch: {
        ...(mode !== undefined ? { mode } : {}),
        ...(throttle429Count !== undefined ? { throttle429Count } : {}),
        ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}),
        ...(record.expectedApiKey !== undefined
          ? { expectedApiKey: readNullableString("expectedApiKey") }
          : {}),
        ...(record.expectedSiteId !== undefined
          ? { expectedSiteId: readNullableString("expectedSiteId") }
          : {}),
        ...(record.expectedAccountId !== undefined
          ? { expectedAccountId: readNullableString("expectedAccountId") }
          : {}),
      },
    };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Invalid admin config payload",
    };
  }
}

export function createWixMockRequestHandler(
  store: WixMockStore,
): (req: IncomingMessage, res: ServerResponse) => Promise<void> {
  return async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const method = (req.method ?? "GET").toUpperCase();
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    const pathname = url.pathname;

    // Health endpoint (no auth, no throttle)
    if (method === "GET" && pathname === "/health") {
      sendJson(res, 200, { status: "ok", catalogMode: store.getMode() });
      return;
    }

    // Admin control endpoints (no Wix auth, no throttle)
    if (pathname.startsWith("/__admin/")) {
      if (method === "GET" && pathname === "/__admin/state") {
        sendJson(res, 200, store.getState());
        return;
      }

      if (method === "POST" && pathname === "/__admin/reset") {
        sendJson(res, 200, store.reset());
        return;
      }

      if (method === "POST" && pathname === "/__admin/config") {
        let body: unknown;
        try {
          body = await readJsonBody(req);
        } catch (error) {
          const status =
            error instanceof Error && error.message === "PAYLOAD_TOO_LARGE" ? 413 : 400;
          sendJson(res, status, { code: "INVALID_JSON", message: "Malformed JSON request body" });
          return;
        }

        const parsed = parseAdminConfigPatch(body);
        if (!parsed.ok || !parsed.patch) {
          sendJson(res, 400, { code: "INVALID_ADMIN_CONFIG", message: parsed.error });
          return;
        }

        sendJson(res, 200, store.configure(parsed.patch));
        return;
      }

      sendJson(res, 404, { code: "NOT_FOUND", message: `Unknown admin endpoint: ${pathname}` });
      return;
    }

    // All /stores/* endpoints require Wix headers and observe 429 throttling
    if (pathname.startsWith("/stores/")) {
      store.recordRequest();

      const authError = validateWixHeaders(req, store);
      if (authError) {
        sendJson(res, 401, { code: "UNAUTHORIZED", message: authError });
        return;
      }

      const throttle = store.consumeThrottle429();
      if (throttle.throttled) {
        sendJson(
          res,
          429,
          {
            code: "TOO_MANY_REQUESTS",
            message: "Simulated Wix Stores API rate limit exceeded",
          },
          { "retry-after": String(throttle.retryAfterSeconds) },
        );
        return;
      }

      // Catalog Versioning endpoint (valid in both V1 and V3 modes)
      if (method === "GET" && pathname === "/stores/v1/catalog/version") {
        sendJson(res, 200, store.getCatalogVersion());
        return;
      }

      // --- Catalog V3 Endpoints ---
      if (pathname.startsWith("/stores/v3/")) {
        if (store.getMode() !== "V3") {
          sendJson(res, 403, {
            code: "CATALOG_VERSION_MISMATCH",
            message: "Catalog V3 endpoints are forbidden while site is configured in V1 mode",
          });
          return;
        }

        if (method === "POST" && pathname === "/stores/v3/products/with-inventory") {
          let body: unknown;
          try {
            body = await readJsonBody(req);
          } catch (error) {
            const status =
              error instanceof Error && error.message === "PAYLOAD_TOO_LARGE" ? 413 : 400;
            sendJson(res, status, { code: "INVALID_JSON", message: "Malformed JSON request body" });
            return;
          }

          const parsed = WixV3CreateProductWithInventoryRequestSchema.safeParse(body);
          if (!parsed.success) {
            sendJson(res, 400, {
              code: "VALIDATION_ERROR",
              message: "Invalid Catalog V3 product-with-inventory payload",
              details: formatZodErrors(parsed.error),
            });
            return;
          }

          const result = store.upsertV3ProductWithInventory(parsed.data);
          sendJson(res, result.created ? 201 : 200, result.response);
          return;
        }

        const v3HandleMatch = /^\/stores\/v3\/products\/by-handle\/([^/]+)$/.exec(pathname);
        if (v3HandleMatch?.[1]) {
          const handle = decodeURIComponent(v3HandleMatch[1]);
          if (method === "GET") {
            const found = store.getV3ProductByHandle(handle);
            if (!found) {
              sendJson(res, 404, {
                code: "PRODUCT_NOT_FOUND",
                message: `Product with handle "${handle}" not found`,
              });
              return;
            }
            sendJson(res, 200, found);
            return;
          }

          if (method === "PATCH") {
            let body: unknown;
            try {
              body = await readJsonBody(req);
            } catch (error) {
              const status =
                error instanceof Error && error.message === "PAYLOAD_TOO_LARGE" ? 413 : 400;
              sendJson(res, status, {
                code: "INVALID_JSON",
                message: "Malformed JSON request body",
              });
              return;
            }

            const parsed = WixV3CreateProductWithInventoryRequestSchema.safeParse(body);
            if (!parsed.success) {
              sendJson(res, 400, {
                code: "VALIDATION_ERROR",
                message: "Invalid Catalog V3 product update payload",
                details: formatZodErrors(parsed.error),
              });
              return;
            }

            const updated = store.updateV3ProductByHandle(handle, parsed.data);
            if (!updated) {
              sendJson(res, 404, {
                code: "PRODUCT_NOT_FOUND",
                message: `Product with handle "${handle}" not found`,
              });
              return;
            }
            sendJson(res, 200, updated);
            return;
          }
        }

        sendJson(res, 404, { code: "NOT_FOUND", message: `Unknown V3 endpoint: ${pathname}` });
        return;
      }

      // --- Catalog V1 Endpoints ---
      if (
        pathname.startsWith("/stores/v1/products") ||
        pathname.startsWith("/stores/v2/inventoryItems/")
      ) {
        if (store.getMode() !== "V1") {
          sendJson(res, 403, {
            code: "CATALOG_VERSION_MISMATCH",
            message: "Catalog V1 endpoints are forbidden while site is configured in V3 mode",
          });
          return;
        }

        if (method === "POST" && pathname === "/stores/v1/products") {
          let body: unknown;
          try {
            body = await readJsonBody(req);
          } catch (error) {
            const status =
              error instanceof Error && error.message === "PAYLOAD_TOO_LARGE" ? 413 : 400;
            sendJson(res, status, { code: "INVALID_JSON", message: "Malformed JSON request body" });
            return;
          }

          const parsed = WixV1CreateProductRequestSchema.safeParse(body);
          if (!parsed.success) {
            sendJson(res, 400, {
              code: "VALIDATION_ERROR",
              message: "Invalid Catalog V1 product payload",
              details: formatZodErrors(parsed.error),
            });
            return;
          }

          const result = store.createOrUpdateV1Product(parsed.data);
          sendJson(res, result.created ? 201 : 200, result.response);
          return;
        }

        const v1SkuMatch = /^\/stores\/v1\/products\/by-sku\/([^/]+)$/.exec(pathname);
        if (method === "GET" && v1SkuMatch?.[1]) {
          const sku = decodeURIComponent(v1SkuMatch[1]);
          const found = store.getV1ProductBySku(sku);
          if (!found) {
            sendJson(res, 404, {
              code: "PRODUCT_NOT_FOUND",
              message: `Product with SKU "${sku}" not found`,
            });
            return;
          }
          sendJson(res, 200, found);
          return;
        }

        const v1IdMatch = /^\/stores\/v1\/products\/([^/]+)$/.exec(pathname);
        if (method === "PATCH" && v1IdMatch?.[1]) {
          const productId = decodeURIComponent(v1IdMatch[1]);
          let body: unknown;
          try {
            body = await readJsonBody(req);
          } catch (error) {
            const status =
              error instanceof Error && error.message === "PAYLOAD_TOO_LARGE" ? 413 : 400;
            sendJson(res, status, { code: "INVALID_JSON", message: "Malformed JSON request body" });
            return;
          }

          const parsed = WixV1CreateProductRequestSchema.safeParse(body);
          if (!parsed.success) {
            sendJson(res, 400, {
              code: "VALIDATION_ERROR",
              message: "Invalid Catalog V1 product update payload",
              details: formatZodErrors(parsed.error),
            });
            return;
          }

          const updated = store.updateV1Product(productId, parsed.data);
          if (!updated) {
            sendJson(res, 404, {
              code: "PRODUCT_NOT_FOUND",
              message: `Product "${productId}" not found`,
            });
            return;
          }
          sendJson(res, 200, updated);
          return;
        }

        const v1InvMatch = /^\/stores\/v2\/inventoryItems\/([^/]+)$/.exec(pathname);
        if ((method === "PATCH" || method === "POST") && v1InvMatch?.[1]) {
          const productId = decodeURIComponent(v1InvMatch[1]);
          let body: unknown;
          try {
            body = await readJsonBody(req);
          } catch (error) {
            const status =
              error instanceof Error && error.message === "PAYLOAD_TOO_LARGE" ? 413 : 400;
            sendJson(res, status, { code: "INVALID_JSON", message: "Malformed JSON request body" });
            return;
          }

          const parsed = WixV1InventoryUpdateRequestSchema.safeParse(body);
          if (!parsed.success) {
            sendJson(res, 400, {
              code: "VALIDATION_ERROR",
              message: "Invalid Catalog V1 inventory payload",
              details: formatZodErrors(parsed.error),
            });
            return;
          }

          const updated = store.updateV1Inventory(productId, parsed.data);
          if (!updated) {
            sendJson(res, 404, {
              code: "PRODUCT_NOT_FOUND",
              message: `Product "${productId}" not found for inventory update`,
            });
            return;
          }
          sendJson(res, 200, updated);
          return;
        }
      }
    }

    sendJson(res, 404, { code: "NOT_FOUND", message: `Route not found: ${method} ${pathname}` });
  };
}
```

- [ ] **Step 2: Implement `packages/wix-mock/src/server.ts`, `packages/wix-mock/src/cli.ts`, and update `packages/wix-mock/src/index.ts`**

Create `packages/wix-mock/src/server.ts`:

```ts
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { createWixMockRequestHandler } from "./router.js";
import {
  WixMockStore,
  type WixMockAdminConfigPatch,
  type WixMockStateSnapshot,
  type WixMockStoreOptions,
} from "./store.js";

export interface WixMockServerOptions extends WixMockStoreOptions {
  readonly host?: string;
  readonly port?: number;
}

export interface WixMockServerHandle {
  readonly server: Server;
  readonly store: WixMockStore;
  start(
    port?: number,
    host?: string,
  ): Promise<{ readonly host: string; readonly port: number; readonly baseUrl: string }>;
  stop(): Promise<void>;
  getBaseUrl(): string;
  configure(patch: WixMockAdminConfigPatch): WixMockStateSnapshot;
  getState(): WixMockStateSnapshot;
  reset(): WixMockStateSnapshot;
}

export function createWixMockServer(options: WixMockServerOptions = {}): WixMockServerHandle {
  const defaultHost = options.host ?? "127.0.0.1";
  const defaultPort = options.port ?? 0;
  const store = new WixMockStore(options);
  const handler = createWixMockRequestHandler(store);

  const server = createServer((req, res) => {
    void handler(req, res).catch((error: unknown) => {
      if (!res.headersSent) {
        const message = error instanceof Error ? error.message : String(error);
        const body = JSON.stringify({ code: "INTERNAL_ERROR", message });
        res.writeHead(500, {
          "content-type": "application/json; charset=utf-8",
          "content-length": String(Buffer.byteLength(body)),
        });
        res.end(body);
      } else {
        res.end();
      }
    });
  });

  let boundHost = defaultHost;
  let boundPort: number | null = null;

  return {
    server,
    store,

    start(port = defaultPort, host = defaultHost) {
      return new Promise((resolve, reject) => {
        const onError = (err: Error) => {
          server.off("listening", onListening);
          reject(err);
        };
        const onListening = () => {
          server.off("error", onError);
          const address = server.address() as AddressInfo | null;
          if (!address || typeof address === "string") {
            reject(new Error("Failed to determine listening address for Wix mock server"));
            return;
          }
          boundHost = host;
          boundPort = address.port;
          resolve({
            host: boundHost,
            port: boundPort,
            baseUrl: `http://${boundHost}:${boundPort}`,
          });
        };

        server.once("error", onError);
        server.once("listening", onListening);
        server.listen(port, host);
      });
    },

    stop() {
      return new Promise((resolve, reject) => {
        if (!server.listening) {
          boundPort = null;
          resolve();
          return;
        }
        server.close((err) => {
          boundPort = null;
          if (err) {
            reject(err);
            return;
          }
          resolve();
        });
      });
    },

    getBaseUrl() {
      if (boundPort === null) {
        throw new Error("Wix mock server is not listening. Call start() first.");
      }
      return `http://${boundHost}:${boundPort}`;
    },

    configure(patch) {
      return store.configure(patch);
    },

    getState() {
      return store.getState();
    },

    reset() {
      return store.reset();
    },
  };
}
```

Create `packages/wix-mock/src/cli.ts`:

```ts
import { WixCatalogModeSchema } from "@salvage/types";
import { createWixMockServer } from "./server.js";

function parseNonNegativeInt(raw: string | undefined, fallback: number): number {
  if (!raw) {
    return fallback;
  }
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isInteger(parsed) || parsed < 0) {
    throw new Error(`Invalid numeric env value: "${raw}"`);
  }
  return parsed;
}

async function main() {
  const host = process.env.WIX_MOCK_HOST?.trim() || "127.0.0.1";
  const port = parseNonNegativeInt(process.env.WIX_MOCK_PORT, 4010);
  const modeInput = process.env.WIX_MOCK_CATALOG_MODE?.trim() || "V3";
  const mode = WixCatalogModeSchema.parse(modeInput);
  const throttle429Count = parseNonNegativeInt(process.env.WIX_MOCK_THROTTLE_429_COUNT, 0);

  const mockServer = createWixMockServer({
    host,
    port,
    mode,
    throttle429Count,
  });

  const info = await mockServer.start(port, host);
  console.log(
    `[wix-mock] Listening on ${info.baseUrl} (mode=${mode}, throttle429Count=${throttle429Count})`,
  );

  const shutdown = () => {
    console.log("[wix-mock] Shutting down...");
    void mockServer.stop().finally(() => {
      process.exit(0);
    });
  };

  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
}

main().catch((error: unknown) => {
  console.error(
    `[wix-mock] Startup failed: ${error instanceof Error ? error.message : String(error)}`,
  );
  process.exit(1);
});
```

Update `packages/wix-mock/src/index.ts`:

```ts
import type {
  WixCatalogMode,
  WixCatalogVersionResponse,
  WixV1CreateProductRequest,
  WixV3CreateProductWithInventoryRequest,
  WorkspacePackageInfo,
} from "@salvage/types";

export const WIX_MOCK_PACKAGE_INFO: WorkspacePackageInfo = {
  name: "@salvage/wix-mock",
  ready: true,
};

export interface WixMockServerContract {
  readonly mode: WixCatalogMode;
  getCatalogVersion(): WixCatalogVersionResponse;
  acceptV1Create(payload: WixV1CreateProductRequest): Promise<void>;
  acceptV3Create(payload: WixV3CreateProductWithInventoryRequest): Promise<void>;
}

export * from "./store.js";
export * from "./router.js";
export * from "./server.js";
```

- [ ] **Step 3: Wire `"start"` script in `packages/wix-mock/package.json` and `"wix-mock:start"` in root `package.json`**

Update `packages/wix-mock/package.json` `"scripts"`:

- Add `"start": "pnpm --filter @salvage/wix-mock... build && node dist/cli.js"`

Update root `package.json` `"scripts"`:

- Add `"wix-mock:start": "pnpm --filter @salvage/wix-mock start"`

- [ ] **Step 4: Format, typecheck, lint, and build `@salvage/wix-mock`**

Run:

```bash
pnpm exec prettier --write packages/wix-mock/src/router.ts packages/wix-mock/src/server.ts packages/wix-mock/src/cli.ts packages/wix-mock/src/index.ts packages/wix-mock/package.json package.json
pnpm --filter @salvage/wix-mock typecheck
pnpm --filter @salvage/wix-mock lint
pnpm --filter @salvage/wix-mock build
```

Expected: All exit `0`.

- [ ] **Step 5: Commit**

```bash
git add packages/wix-mock/src/router.ts packages/wix-mock/src/server.ts packages/wix-mock/src/cli.ts packages/wix-mock/src/index.ts packages/wix-mock/package.json package.json
git commit -m "feat(wix-mock): add HTTP router, programmatic server, and standalone CLI (#7)"
```

---

### Task 3: End-to-End HTTP Integration Tests & Full Verification Gate (`server.integration.test.ts`)

**Files:**

- Create: `packages/wix-mock/src/server.integration.test.ts`

**Interfaces:**

- Consumes: `createWixMockServer`, `WixMockServerHandle` from `./index.js`, plus response Zod schemas from `@salvage/types`.
- Produces: Complete HTTP integration test suite verifying auth headers, V1/V3 version detection & `403` mismatches, idempotent V3 `handle` upserts + inventory pairing, V1 product + inventory updates, `429` throttling + `Retry-After` + recovery, and `/__admin/*` control endpoints.

- [ ] **Step 1: Write HTTP integration tests in `packages/wix-mock/src/server.integration.test.ts`**

Create `packages/wix-mock/src/server.integration.test.ts`:

```ts
import {
  WixCatalogVersionResponseSchema,
  WixV1InventoryUpdateResponseSchema,
  WixV1ProductResponseSchema,
  WixV3ProductWithInventoryResponseSchema,
} from "@salvage/types";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createWixMockServer, type WixMockServerHandle } from "./index.js";

const AUTH_HEADERS = {
  Authorization: "local-mock-wix-api-key",
  "wix-site-id": "local-mock-site-id",
  "wix-account-id": "local-mock-account-id",
  "content-type": "application/json",
};

const V3_PAYLOAD = {
  product: {
    name: "Victorian Carved Mahogany Hall Chair",
    handle: "slv-1890-chair-001",
    productType: "PHYSICAL",
    description: "Late 19th-century English mahogany hall chair.",
    sku: "SLV-1890-CHAIR-001",
    price: { amount: "485.00", currency: "USD" },
    visible: true,
    media: { items: [{ url: "https://images.salvagehub.example/chair.jpg" }] },
  },
  inventory: {
    trackQuantity: true,
    quantity: 1,
    inStock: true,
  },
};

const V1_PAYLOAD = {
  product: {
    name: "Art Deco Hammered Brass Desk Lamp",
    productType: "physical",
    priceData: { price: 320, currency: "USD" },
    description: "1920s hammered brass desk lamp.",
    sku: "SLV-1925-LAMP-002",
    visible: true,
    manageVariants: false,
  },
};

describe("Wix Mock HTTP server integration (@salvage/wix-mock)", () => {
  let mockServer: WixMockServerHandle;
  let baseUrl: string;

  beforeAll(async () => {
    mockServer = createWixMockServer({ mode: "V3" });
    const started = await mockServer.start(0, "127.0.0.1");
    baseUrl = started.baseUrl;
  });

  beforeEach(() => {
    mockServer.reset();
    mockServer.configure({
      mode: "V3",
      throttle429Count: 0,
      retryAfterSeconds: 1,
      expectedApiKey: null,
      expectedSiteId: null,
      expectedAccountId: null,
    });
  });

  afterAll(async () => {
    await mockServer.stop();
  });

  it("enforces required Wix auth headers and optional exact credential matching", async () => {
    const missing = await fetch(`${baseUrl}/stores/v1/catalog/version`);
    expect(missing.status).toBe(401);

    mockServer.configure({
      expectedApiKey: "expected-key",
      expectedSiteId: "expected-site",
      expectedAccountId: "expected-account",
    });

    const wrong = await fetch(`${baseUrl}/stores/v1/catalog/version`, {
      headers: AUTH_HEADERS,
    });
    expect(wrong.status).toBe(401);

    const valid = await fetch(`${baseUrl}/stores/v1/catalog/version`, {
      headers: {
        Authorization: "Bearer expected-key",
        "wix-site-id": "expected-site",
        "wix-account-id": "expected-account",
      },
    });
    expect(valid.status).toBe(200);
    expect(WixCatalogVersionResponseSchema.parse(await valid.json())).toEqual({
      catalogVersion: "V3_CATALOG",
    });
  });

  it("returns 403 on V3 endpoints when configured in V1 mode and 403 on V1 endpoints in V3 mode", async () => {
    // V3 mode rejects V1 product endpoint
    const v1InV3 = await fetch(`${baseUrl}/stores/v1/products`, {
      method: "POST",
      headers: AUTH_HEADERS,
      body: JSON.stringify(V1_PAYLOAD),
    });
    expect(v1InV3.status).toBe(403);

    // Switch to V1 via admin endpoint
    const cfgRes = await fetch(`${baseUrl}/__admin/config`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ mode: "V1" }),
    });
    expect(cfgRes.status).toBe(200);

    const verRes = await fetch(`${baseUrl}/stores/v1/catalog/version`, { headers: AUTH_HEADERS });
    expect(WixCatalogVersionResponseSchema.parse(await verRes.json())).toEqual({
      catalogVersion: "V1_CATALOG",
    });

    // V1 mode rejects V3 endpoint with 403
    const v3InV1 = await fetch(`${baseUrl}/stores/v3/products/with-inventory`, {
      method: "POST",
      headers: AUTH_HEADERS,
      body: JSON.stringify(V3_PAYLOAD),
    });
    expect(v3InV1.status).toBe(403);
  });

  it("supports idempotent V3 handle upserts, paired inventory, lookup, and PATCH updates", async () => {
    const first = await fetch(`${baseUrl}/stores/v3/products/with-inventory`, {
      method: "POST",
      headers: AUTH_HEADERS,
      body: JSON.stringify(V3_PAYLOAD),
    });
    expect(first.status).toBe(201);
    const firstBody = WixV3ProductWithInventoryResponseSchema.parse(await first.json());
    expect(firstBody.inventory.productId).toBe(firstBody.product.id);
    expect(firstBody.inventory.quantity).toBe(1);

    // Re-POST same handle updates idempotently without duplicating
    const second = await fetch(`${baseUrl}/stores/v3/products/with-inventory`, {
      method: "POST",
      headers: AUTH_HEADERS,
      body: JSON.stringify({
        ...V3_PAYLOAD,
        product: { ...V3_PAYLOAD.product, name: "Victorian Hall Chair (Re-synced)" },
        inventory: { trackQuantity: true, quantity: 4, inStock: true },
      }),
    });
    expect(second.status).toBe(200);
    const secondBody = WixV3ProductWithInventoryResponseSchema.parse(await second.json());
    expect(secondBody.product.id).toBe(firstBody.product.id);
    expect(secondBody.product.name).toBe("Victorian Hall Chair (Re-synced)");
    expect(secondBody.inventory.quantity).toBe(4);

    // Lookup and PATCH by handle
    const lookup = await fetch(`${baseUrl}/stores/v3/products/by-handle/slv-1890-chair-001`, {
      headers: AUTH_HEADERS,
    });
    expect(lookup.status).toBe(200);
    expect(WixV3ProductWithInventoryResponseSchema.parse(await lookup.json()).product.id).toBe(
      firstBody.product.id,
    );

    const patched = await fetch(`${baseUrl}/stores/v3/products/by-handle/slv-1890-chair-001`, {
      method: "PATCH",
      headers: AUTH_HEADERS,
      body: JSON.stringify({
        ...V3_PAYLOAD,
        product: { ...V3_PAYLOAD.product, name: "Victorian Hall Chair (Patched)" },
      }),
    });
    expect(patched.status).toBe(200);
    expect(WixV3ProductWithInventoryResponseSchema.parse(await patched.json()).product.name).toBe(
      "Victorian Hall Chair (Patched)",
    );

    const stateRes = await fetch(`${baseUrl}/__admin/state`);
    const state = (await stateRes.json()) as {
      products: unknown[];
      inventoryItems: unknown[];
    };
    expect(state.products).toHaveLength(1);
    expect(state.inventoryItems).toHaveLength(1);
  });

  it("supports V1 product create/update/lookup and paired inventoryItems updates", async () => {
    mockServer.configure({ mode: "V1" });

    const createRes = await fetch(`${baseUrl}/stores/v1/products`, {
      method: "POST",
      headers: AUTH_HEADERS,
      body: JSON.stringify(V1_PAYLOAD),
    });
    expect(createRes.status).toBe(201);
    const created = WixV1ProductResponseSchema.parse(await createRes.json());

    const invRes = await fetch(`${baseUrl}/stores/v2/inventoryItems/${created.product.id}`, {
      method: "PATCH",
      headers: AUTH_HEADERS,
      body: JSON.stringify({
        inventoryItem: { trackQuantity: true, quantity: 2, inStock: true },
      }),
    });
    expect(invRes.status).toBe(200);
    const invBody = WixV1InventoryUpdateResponseSchema.parse(await invRes.json());
    expect(invBody.inventoryItem.productId).toBe(created.product.id);
    expect(invBody.inventoryItem.quantity).toBe(2);

    const bySku = await fetch(`${baseUrl}/stores/v1/products/by-sku/SLV-1925-LAMP-002`, {
      headers: AUTH_HEADERS,
    });
    expect(bySku.status).toBe(200);
    expect(WixV1ProductResponseSchema.parse(await bySku.json()).product.id).toBe(
      created.product.id,
    );

    const updateRes = await fetch(`${baseUrl}/stores/v1/products/${created.product.id}`, {
      method: "PATCH",
      headers: AUTH_HEADERS,
      body: JSON.stringify({
        ...V1_PAYLOAD,
        product: { ...V1_PAYLOAD.product, name: "Art Deco Lamp (Updated)" },
      }),
    });
    expect(updateRes.status).toBe(200);
    expect(WixV1ProductResponseSchema.parse(await updateRes.json()).product.name).toBe(
      "Art Deco Lamp (Updated)",
    );
  });

  it("simulates 429 Too Many Requests for N consecutive requests then recovers cleanly", async () => {
    const cfgRes = await fetch(`${baseUrl}/__admin/config`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ throttle429Count: 2, retryAfterSeconds: 2 }),
    });
    expect(cfgRes.status).toBe(200);

    const r1 = await fetch(`${baseUrl}/stores/v3/products/with-inventory`, {
      method: "POST",
      headers: AUTH_HEADERS,
      body: JSON.stringify(V3_PAYLOAD),
    });
    expect(r1.status).toBe(429);
    expect(r1.headers.get("retry-after")).toBe("2");

    const r2 = await fetch(`${baseUrl}/stores/v3/products/with-inventory`, {
      method: "POST",
      headers: AUTH_HEADERS,
      body: JSON.stringify(V3_PAYLOAD),
    });
    expect(r2.status).toBe(429);

    const r3 = await fetch(`${baseUrl}/stores/v3/products/with-inventory`, {
      method: "POST",
      headers: AUTH_HEADERS,
      body: JSON.stringify(V3_PAYLOAD),
    });
    expect(r3.status).toBe(201);

    // Admin reset clears products and counters
    const resetRes = await fetch(`${baseUrl}/__admin/reset`, { method: "POST" });
    expect(resetRes.status).toBe(200);
    const resetState = (await resetRes.json()) as { products: unknown[]; requestCount: number };
    expect(resetState.products).toHaveLength(0);
    expect(resetState.requestCount).toBe(0);
  });
});
```

- [ ] **Step 2: Format and run full monorepo verification gate**

Run:

```bash
pnpm exec prettier --write packages/wix-mock/src/server.integration.test.ts
pnpm run check:adr
pnpm run build
pnpm run typecheck
pnpm run lint
pnpm run test
```

Expected:

- `packages/wix-mock` tests: `3` test files (`index.test.ts`, `store.test.ts`, `server.integration.test.ts`), `10` tests passing
- Full monorepo `build`, `typecheck`, `lint`, `check:adr`, and `test` all exit `0`.

- [ ] **Step 3: Smoke-test standalone local process (`dist/cli.js`)**

Start `WIX_MOCK_PORT=4019 node packages/wix-mock/dist/cli.js`, probe `GET http://127.0.0.1:4019/health`, confirm `200 {"status":"ok","catalogMode":"V3"}`, and stop the process cleanly (all within one command).

- [ ] **Step 4: Commit**

```bash
git add packages/wix-mock/src/server.integration.test.ts
git commit -m "test(wix-mock): add HTTP integration tests for V1/V3 modes, upserts, and 429 throttling (#7)"
```
