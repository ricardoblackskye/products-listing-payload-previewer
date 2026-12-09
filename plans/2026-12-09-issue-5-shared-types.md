# Shared Types & Validation (`packages/types`, Issue #5) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Establish `@salvage/types` (`packages/types`) as the single source of truth for canonical antique listing Zod schemas, Wix Catalog V1/V3 request/response DTOs, inferred TypeScript types, and structured validation helpers (`parseListing`, `validateForWixSync`), wired into all downstream workspaces for compile-time contract safety.

**Architecture:** Add `zod` (`^4.6.7`) to `packages/types` and decompose schemas into focused, acyclic ESM modules under `packages/types/src/`: `listing.ts` (canonical listing, dimensions, condition grade, sync status, create/update inputs), `wix.ts` (catalog version detection, V1 & V3 product/inventory DTOs, `skuToWixHandle`, sync event schema), `validation.ts` (`parseListing`, `safeParseListing`, `validateForWixSync`, field-level error types for `<ValidationAlertList />`), and `index.ts` (barrel exports). Wire downstream workspace placeholders to import domain contracts exclusively from `@salvage/types` so schema drift surfaces compile-time errors immediately across the monorepo.

**Tech Stack:** TypeScript 5.9 (strict mode + `noUncheckedIndexedAccess`), Zod 4 (`^4.6.7`), Vitest 4, Turborepo, pnpm workspaces (`pnpm@12.28.0`), ESLint 9, Prettier 3.

## Global Constraints

- From Issue #5: Define canonical Zod schemas for antique listings (`id`, `sku`, `title`, `description`, `price`, `currency`, `dimensions`, `conditionGrade`, `periodEra`, `mediaUrls`, `syncStatus`, `wixProductId`, `lastSyncedAt`).
- From Issue #5: Define Wix Catalog V1 and Catalog V3 request/response DTOs and validation schemas.
- From Issue #5: Export inferred TypeScript types and validation helpers (`parseListing`, `validateForWixSync`).
- From Issue #5: Add unit tests in Vitest covering valid payloads, missing required fields, and boundary edge cases.
- From Issue #5 Acceptance Criteria: All downstream workspaces import domain types exclusively from `@salvage/types`.
- From Issue #5 Acceptance Criteria: Modifying a schema field in `packages/types` immediately triggers compile-time type errors across dependent packages when contracts drift.
- Downstream alignment (Issues #6–#11):
  - Sync states MUST be `"DRAFT" | "READY" | "SYNCING" | "SYNCED" | "FAILED"`.
  - Wix catalog modes MUST support `"V1"` and `"V3"` (mapping Wix versioning codes `"V1_CATALOG"` and `"V3_CATALOG"`).
  - Wix V3 MUST map dealer `sku` deterministically to Wix V3 `handle` and pair product + inventory (`Create Product With Inventory`).
  - `validateForWixSync` MUST return field-level validation errors (`{ field, message, code }`) directly consumable by `<ValidationAlertList />` in `packages/ui` (Issue #9).
- Code style & tooling: Use Zod v4 APIs (`z.uuid()`, `z.url({ protocol: /^https?$/ })`, `z.iso.datetime()`, `z.int()`), explicit `.js` relative import extensions for ESM compatibility, strict TypeScript with zero `any`, zero ESLint errors, and Prettier formatting.
- Git hygiene: Work on branch `feat/issue-5-shared-types`; stage only files touched by each task (do not touch, revert, or stage unrelated unstaged edits such as `README.md`).

---

## File Structure

| File                                    | Responsibility                                                                                                                                                                                                                                                                  |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/types/package.json`           | Adds `zod` runtime dependency (`^4.6.7`).                                                                                                                                                                                                                                       |
| `packages/types/src/listing.ts`         | Canonical antique listing Zod schemas (`SyncStatusSchema`, `ConditionGradeSchema`, `CurrencyCodeSchema`, `DimensionUnitSchema`, `DimensionsSchema`, `SkuSchema`, `MediaUrlSchema`, `ListingSchema`, `CreateListingInputSchema`, `UpdateListingInputSchema`) and inferred types. |
| `packages/types/src/wix.ts`             | Wix Catalog Versioning, Catalog V1 product & inventory DTO schemas, Catalog V3 product-with-inventory DTO schemas, `skuToWixHandle` helper, `SyncEventSchema`, and inferred types.                                                                                              |
| `packages/types/src/validation.ts`      | `ValidationFieldError`, `ValidationResult<T>`, `WixSyncReadyListingSchema`, `parseListing`, `safeParseListing`, and `validateForWixSync`.                                                                                                                                       |
| `packages/types/src/index.ts`           | Barrel exporting all schemas, inferred types, validation helpers, and `WorkspacePackageInfo` / `TYPES_PACKAGE_INFO`.                                                                                                                                                            |
| `packages/types/src/listing.test.ts`    | Vitest unit tests covering valid listing payloads, missing required fields, and boundary edge cases (SKU, price, currency, dimensions, URLs, timestamps).                                                                                                                       |
| `packages/types/src/wix.test.ts`        | Vitest unit tests covering Catalog Versioning DTOs, V1 product/inventory DTOs, V3 product-with-inventory DTOs, `skuToWixHandle`, and `SyncEventSchema`.                                                                                                                         |
| `packages/types/src/validation.test.ts` | Vitest unit tests covering `parseListing`, `safeParseListing`, and `validateForWixSync` (field-level errors, Wix readiness rules, edge cases).                                                                                                                                  |
| `packages/db/src/index.ts`              | Imports and references `Listing`, `SyncEvent`, and `SyncStatus` from `@salvage/types`.                                                                                                                                                                                          |
| `packages/wix-mock/src/index.ts`        | Imports and references `WixCatalogMode`, `WixCatalogVersionResponse`, `WixV1CreateProductRequest`, and `WixV3CreateProductWithInventoryRequest` from `@salvage/types`.                                                                                                          |
| `packages/wix-client/src/index.ts`      | Imports and references `Listing`, `WixCatalogMode`, `WixV3ProductWithInventoryResponse`, and `validateForWixSync` from `@salvage/types`.                                                                                                                                        |
| `packages/ui/src/index.ts`              | Imports and references `Listing`, `SyncStatus`, and `ValidationFieldError` from `@salvage/types`.                                                                                                                                                                               |
| `apps/storefront/src/index.ts`          | Imports and references `Listing` from `@salvage/types`.                                                                                                                                                                                                                         |
| `apps/dealer-portal/src/index.ts`       | Imports and references `CreateListingInput`, `Listing`, and `ValidationResult` from `@salvage/types`.                                                                                                                                                                           |

---

### Task 1: Add `zod` Dependency & Canonical Antique Listing Schemas (`listing.ts`)

**Files:**

- Modify: `packages/types/package.json`
- Modify: `pnpm-lock.yaml` (via `pnpm add`)
- Create: `packages/types/src/listing.ts`
- Test: `packages/types/src/listing.test.ts`

**Interfaces:**

- Consumes: `zod` (`^4.6.7`).
- Produces:
  - Schemas: `SyncStatusSchema`, `ConditionGradeSchema`, `CurrencyCodeSchema`, `DimensionUnitSchema`, `DimensionsSchema`, `SkuSchema`, `MediaUrlSchema`, `ListingSchema`, `CreateListingInputSchema`, `UpdateListingInputSchema`
  - Types: `SyncStatus`, `ConditionGrade`, `CurrencyCode`, `DimensionUnit`, `Dimensions`, `Listing`, `CreateListingInput`, `UpdateListingInput`

- [ ] **Step 1: Add `zod` to `packages/types`**

Run: `pnpm --filter @salvage/types add zod@^4.6.7`
Expected: `packages/types/package.json` lists `"zod": "^4.6.7"` under `"dependencies"` and `pnpm-lock.yaml` updates cleanly.

- [ ] **Step 2: Write the failing unit tests for canonical listing schemas**

Create `packages/types/src/listing.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import {
  ConditionGradeSchema,
  CreateListingInputSchema,
  DimensionsSchema,
  ListingSchema,
  SkuSchema,
  SyncStatusSchema,
  UpdateListingInputSchema,
} from "./listing.js";

const VALID_LISTING = {
  id: "550e8400-e29b-41d4-a716-446655440000",
  sku: "ANT-1890-CHAIR-01",
  title: "Victorian Mahogany Side Chair",
  description: "Restored 19th-century mahogany side chair with original carved back.",
  price: 425.5,
  currency: "USD",
  dimensions: {
    width: 19.5,
    height: 36,
    depth: 18,
    unit: "IN" as const,
  },
  conditionGrade: "VERY_GOOD" as const,
  periodEra: "Victorian (1837-1901)",
  mediaUrls: ["https://cdn.example.com/items/chair-01-front.jpg"],
  syncStatus: "READY" as const,
  wixProductId: null,
  lastSyncedAt: null,
};

describe("canonical antique listing schemas", () => {
  it("parses a complete valid antique listing payload", () => {
    const parsed = ListingSchema.parse(VALID_LISTING);
    expect(parsed).toEqual(VALID_LISTING);
  });

  it("accepts all supported sync statuses and condition grades", () => {
    for (const status of ["DRAFT", "READY", "SYNCING", "SYNCED", "FAILED"]) {
      expect(SyncStatusSchema.parse(status)).toBe(status);
    }

    for (const grade of ["EXCELLENT", "VERY_GOOD", "GOOD", "FAIR", "RESTORATION_REQUIRED"]) {
      expect(ConditionGradeSchema.parse(grade)).toBe(grade);
    }
  });

  it("accepts synced listings with wixProductId and ISO-8601 lastSyncedAt", () => {
    const parsed = ListingSchema.parse({
      ...VALID_LISTING,
      syncStatus: "SYNCED",
      wixProductId: "wix-prod-12345",
      lastSyncedAt: "2026-12-09T12:30:00Z",
    });

    expect(parsed.wixProductId).toBe("wix-prod-12345");
    expect(parsed.lastSyncedAt).toBe("2026-12-09T12:30:00Z");
  });

  it("rejects missing required fields", () => {
    const result = ListingSchema.safeParse({
      id: VALID_LISTING.id,
      sku: VALID_LISTING.sku,
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      const missingPaths = result.error.issues.map((issue) => issue.path.join("."));
      expect(missingPaths).toContain("title");
      expect(missingPaths).toContain("price");
      expect(missingPaths).toContain("dimensions");
      expect(missingPaths).toContain("conditionGrade");
      expect(missingPaths).toContain("periodEra");
      expect(missingPaths).toContain("syncStatus");
    }
  });

  it("enforces boundary edge cases for sku, price, currency, dimensions, and mediaUrls", () => {
    expect(SkuSchema.safeParse("AB").success).toBe(false);
    expect(SkuSchema.safeParse("-BAD-SKU").success).toBe(false);
    expect(SkuSchema.safeParse("HAS SPACE").success).toBe(false);
    expect(SkuSchema.safeParse("A".repeat(65)).success).toBe(false);
    expect(SkuSchema.safeParse("SKU_01.A-B").success).toBe(true);

    expect(ListingSchema.safeParse({ ...VALID_LISTING, price: 0 }).success).toBe(false);
    expect(ListingSchema.safeParse({ ...VALID_LISTING, price: -10 }).success).toBe(false);
    expect(ListingSchema.safeParse({ ...VALID_LISTING, price: 1_000_000.01 }).success).toBe(false);
    expect(ListingSchema.safeParse({ ...VALID_LISTING, currency: "usd" }).success).toBe(false);
    expect(ListingSchema.safeParse({ ...VALID_LISTING, currency: "US" }).success).toBe(false);

    expect(
      DimensionsSchema.safeParse({ width: 0, height: 10, depth: 10, unit: "IN" }).success,
    ).toBe(false);
    expect(
      DimensionsSchema.safeParse({ width: 10, height: 10, depth: 10, unit: "CM", weightKg: 12.5 })
        .success,
    ).toBe(true);

    expect(
      ListingSchema.safeParse({
        ...VALID_LISTING,
        mediaUrls: ["javascript:alert(1)"],
      }).success,
    ).toBe(false);
    expect(
      ListingSchema.safeParse({
        ...VALID_LISTING,
        mediaUrls: Array.from({ length: 21 }, (_, i) => `https://cdn.example.com/${i}.jpg`),
      }).success,
    ).toBe(false);
    expect(
      ListingSchema.safeParse({
        ...VALID_LISTING,
        lastSyncedAt: "not-a-timestamp",
      }).success,
    ).toBe(false);
  });

  it("applies sensible defaults in CreateListingInputSchema and partial updates in UpdateListingInputSchema", () => {
    const created = CreateListingInputSchema.parse({
      sku: "ANT-1920-LAMP-02",
      title: "Art Deco Brass Table Lamp",
      description: "",
      price: 185,
      dimensions: { width: 10, height: 22, depth: 10 },
      conditionGrade: "GOOD",
      periodEra: "Art Deco (1920s)",
    });

    expect(created.currency).toBe("USD");
    expect(created.syncStatus).toBe("DRAFT");
    expect(created.mediaUrls).toEqual([]);
    expect(created.dimensions.unit).toBe("IN");

    const patch = UpdateListingInputSchema.parse({
      price: 199,
      syncStatus: "READY",
    });
    expect(patch).toEqual({ price: 199, syncStatus: "READY" });
  });
});
```

- [ ] **Step 3: Run test to verify it fails**

Run: `pnpm --filter @salvage/types test`
Expected: FAIL with module resolution error (`Failed to resolve import "./listing.js"`).

- [ ] **Step 4: Implement `packages/types/src/listing.ts`**

Create `packages/types/src/listing.ts`:

```ts
import { z } from "zod";

export const SyncStatusSchema = z.enum(["DRAFT", "READY", "SYNCING", "SYNCED", "FAILED"]);
export type SyncStatus = z.infer<typeof SyncStatusSchema>;

export const ConditionGradeSchema = z.enum([
  "EXCELLENT",
  "VERY_GOOD",
  "GOOD",
  "FAIR",
  "RESTORATION_REQUIRED",
]);
export type ConditionGrade = z.infer<typeof ConditionGradeSchema>;

export const CurrencyCodeSchema = z
  .string()
  .trim()
  .regex(/^[A-Z]{3}$/, "Currency must be a 3-letter uppercase ISO-4217 code");
export type CurrencyCode = z.infer<typeof CurrencyCodeSchema>;

export const DimensionUnitSchema = z.enum(["IN", "CM"]);
export type DimensionUnit = z.infer<typeof DimensionUnitSchema>;

export const DimensionsSchema = z.object({
  width: z.number().finite().positive("Width must be greater than 0"),
  height: z.number().finite().positive("Height must be greater than 0"),
  depth: z.number().finite().positive("Depth must be greater than 0"),
  unit: DimensionUnitSchema.default("IN"),
  weightKg: z.number().finite().positive("Weight must be greater than 0").optional(),
});
export type Dimensions = z.infer<typeof DimensionsSchema>;

export const SkuSchema = z
  .string()
  .trim()
  .min(3, "SKU must be at least 3 characters")
  .max(64, "SKU must be at most 64 characters")
  .regex(
    /^[A-Za-z0-9][A-Za-z0-9._-]*$/,
    "SKU must start with an alphanumeric character and contain only letters, numbers, '.', '_', or '-'",
  );

export const MediaUrlSchema = z.url({
  protocol: /^https?$/,
  message: "Media URL must be a valid HTTP or HTTPS URL",
});

export const ListingSchema = z.object({
  id: z.uuid("Listing id must be a valid UUID"),
  sku: SkuSchema,
  title: z.string().trim().min(1, "Title is required").max(160, "Title must be at most 160 chars"),
  description: z.string().trim().max(5000, "Description must be at most 5000 chars"),
  price: z
    .number()
    .finite()
    .positive("Price must be greater than 0")
    .max(1_000_000, "Price must not exceed 1,000,000"),
  currency: CurrencyCodeSchema,
  dimensions: DimensionsSchema,
  conditionGrade: ConditionGradeSchema,
  periodEra: z
    .string()
    .trim()
    .min(1, "Period/era is required")
    .max(100, "Period/era must be at most 100 chars"),
  mediaUrls: z.array(MediaUrlSchema).max(20, "At most 20 media URLs are allowed"),
  syncStatus: SyncStatusSchema,
  wixProductId: z.string().trim().min(1).nullable(),
  lastSyncedAt: z.iso.datetime().nullable(),
});
export type Listing = z.infer<typeof ListingSchema>;

export const CreateListingInputSchema = ListingSchema.omit({
  id: true,
  wixProductId: true,
  lastSyncedAt: true,
}).extend({
  currency: CurrencyCodeSchema.default("USD"),
  mediaUrls: z.array(MediaUrlSchema).max(20, "At most 20 media URLs are allowed").default([]),
  syncStatus: SyncStatusSchema.default("DRAFT"),
});
export type CreateListingInput = z.infer<typeof CreateListingInputSchema>;

export const UpdateListingInputSchema = CreateListingInputSchema.partial();
export type UpdateListingInput = z.infer<typeof UpdateListingInputSchema>;
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `pnpm --filter @salvage/types test`
Expected: PASS (`listing.test.ts` 6/6 tests passing, plus `index.test.ts` 1/1).

- [ ] **Step 6: Commit**

```bash
git add packages/types/package.json pnpm-lock.yaml packages/types/src/listing.ts packages/types/src/listing.test.ts
git commit -m "feat(types): add Zod dependency and canonical antique listing schemas (#5)"
```

---

### Task 2: Wix Catalog V1/V3 DTOs, Versioning & Sync Event Schemas (`wix.ts`)

**Files:**

- Create: `packages/types/src/wix.ts`
- Test: `packages/types/src/wix.test.ts`

**Interfaces:**

- Consumes: `CurrencyCodeSchema`, `MediaUrlSchema`, `SkuSchema` from `./listing.js` (Task 1).
- Produces:
  - Versioning: `WixCatalogModeSchema`, `WixCatalogMode`, `WixCatalogVersionCodeSchema`, `WixCatalogVersionCode`, `WixCatalogVersionResponseSchema`, `WixCatalogVersionResponse`
  - Handle helper: `WixV3HandleSchema`, `WixV3Handle`, `skuToWixHandle(sku: string): string`
  - V1 DTOs: `WixMediaItemSchema`, `WixV1CreateProductRequestSchema`, `WixV1CreateProductRequest`, `WixV1ProductResponseSchema`, `WixV1ProductResponse`, `WixV1InventoryUpdateRequestSchema`, `WixV1InventoryUpdateRequest`, `WixV1InventoryUpdateResponseSchema`, `WixV1InventoryUpdateResponse`
  - V3 DTOs: `WixV3InventoryInputSchema`, `WixV3CreateProductWithInventoryRequestSchema`, `WixV3CreateProductWithInventoryRequest`, `WixV3ProductWithInventoryResponseSchema`, `WixV3ProductWithInventoryResponse`
  - Audit log DTO: `SyncEventStatusSchema`, `SyncEventSchema`, `SyncEvent`

- [ ] **Step 1: Write the failing unit tests for Wix V1/V3 DTOs and helpers**

Create `packages/types/src/wix.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import {
  SyncEventSchema,
  WixCatalogVersionResponseSchema,
  WixV1CreateProductRequestSchema,
  WixV1InventoryUpdateRequestSchema,
  WixV1InventoryUpdateResponseSchema,
  WixV1ProductResponseSchema,
  WixV3CreateProductWithInventoryRequestSchema,
  WixV3ProductWithInventoryResponseSchema,
  skuToWixHandle,
} from "./wix.js";

describe("Wix Catalog V1/V3 DTOs and helpers", () => {
  it("parses Wix catalog versioning responses for V1 and V3", () => {
    expect(
      WixCatalogVersionResponseSchema.parse({ catalogVersion: "V1_CATALOG" }).catalogVersion,
    ).toBe("V1_CATALOG");
    expect(
      WixCatalogVersionResponseSchema.parse({ catalogVersion: "V3_CATALOG" }).catalogVersion,
    ).toBe("V3_CATALOG");
    expect(
      WixCatalogVersionResponseSchema.safeParse({ catalogVersion: "V2_CATALOG" }).success,
    ).toBe(false);
  });

  it("normalizes dealer SKUs deterministically into valid Wix V3 handles", () => {
    expect(skuToWixHandle("ANT-1890_Chair.01")).toBe("ant-1890-chair-01");
    expect(skuToWixHandle("  SKU---001  ")).toBe("sku-001");
    expect(() => skuToWixHandle("___")).toThrow(/cannot be normalized/i);
  });

  it("validates Wix Catalog V1 product and inventory request/response DTOs", () => {
    const createReq = WixV1CreateProductRequestSchema.parse({
      product: {
        name: "Victorian Mahogany Side Chair",
        productType: "physical",
        priceData: { price: 425.5, currency: "USD" },
        description: "Restored 19th-century mahogany side chair.",
        sku: "ANT-1890-CHAIR-01",
        media: {
          items: [{ url: "https://cdn.example.com/chair.jpg", altText: "Front view" }],
        },
      },
    });
    expect(createReq.product.visible).toBe(true);
    expect(createReq.product.manageVariants).toBe(false);

    const createRes = WixV1ProductResponseSchema.parse({
      product: {
        id: "wix-v1-100",
        name: "Victorian Mahogany Side Chair",
        sku: "ANT-1890-CHAIR-01",
        priceData: { price: 425.5, currency: "USD" },
        visible: true,
        lastUpdated: "2026-12-09T12:00:00Z",
      },
    });
    expect(createRes.product.id).toBe("wix-v1-100");

    const invReq = WixV1InventoryUpdateRequestSchema.parse({
      inventoryItem: { quantity: 1, inStock: true },
    });
    expect(invReq.inventoryItem.trackQuantity).toBe(true);

    const invRes = WixV1InventoryUpdateResponseSchema.parse({
      inventoryItem: {
        id: "inv-1",
        productId: "wix-v1-100",
        trackQuantity: true,
        quantity: 1,
        inStock: true,
      },
    });
    expect(invRes.inventoryItem.quantity).toBe(1);

    expect(
      WixV1InventoryUpdateRequestSchema.safeParse({
        inventoryItem: { quantity: -1, inStock: false },
      }).success,
    ).toBe(false);
  });

  it("validates Wix Catalog V3 create-product-with-inventory DTOs and rejects malformed handles or prices", () => {
    const v3Req = WixV3CreateProductWithInventoryRequestSchema.parse({
      product: {
        name: "Victorian Mahogany Side Chair",
        handle: "ant-1890-chair-01",
        productType: "PHYSICAL",
        description: "Restored 19th-century mahogany side chair.",
        sku: "ANT-1890-CHAIR-01",
        price: { amount: "425.50", currency: "USD" },
        media: {
          items: [{ url: "https://cdn.example.com/chair.jpg" }],
        },
      },
      inventory: {
        quantity: 1,
        inStock: true,
      },
    });
    expect(v3Req.product.visible).toBe(true);
    expect(v3Req.inventory.trackQuantity).toBe(true);

    const v3Res = WixV3ProductWithInventoryResponseSchema.parse({
      product: {
        id: "wix-v3-200",
        name: "Victorian Mahogany Side Chair",
        handle: "ant-1890-chair-01",
        sku: "ANT-1890-CHAIR-01",
        visible: true,
        updatedDate: "2026-12-09T12:00:00Z",
      },
      inventory: {
        id: "inv-v3-200",
        productId: "wix-v3-200",
        trackQuantity: true,
        quantity: 1,
        inStock: true,
      },
    });
    expect(v3Res.product.handle).toBe("ant-1890-chair-01");

    expect(
      WixV3CreateProductWithInventoryRequestSchema.safeParse({
        ...v3Req,
        product: { ...v3Req.product, handle: "UPPERCASE_BAD" },
      }).success,
    ).toBe(false);

    expect(
      WixV3CreateProductWithInventoryRequestSchema.safeParse({
        ...v3Req,
        product: { ...v3Req.product, price: { amount: "425.555", currency: "USD" } },
      }).success,
    ).toBe(false);
  });

  it("validates sync audit events", () => {
    const event = SyncEventSchema.parse({
      id: "660e8400-e29b-41d4-a716-446655440000",
      listingId: "550e8400-e29b-41d4-a716-446655440000",
      catalogVersion: "V3",
      status: "FAILED",
      httpStatus: 429,
      retryCount: 3,
      errorMessage: "Rate limit exceeded after 3 retries",
      createdAt: "2026-12-09T12:05:00Z",
    });

    expect(event.httpStatus).toBe(429);
    expect(event.retryCount).toBe(3);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @salvage/types test`
Expected: FAIL with module resolution error (`Failed to resolve import "./wix.js"`).

- [ ] **Step 3: Implement `packages/types/src/wix.ts`**

Create `packages/types/src/wix.ts`:

```ts
import { z } from "zod";
import { CurrencyCodeSchema, MediaUrlSchema, SkuSchema } from "./listing.js";

export const WixCatalogModeSchema = z.enum(["V1", "V3"]);
export type WixCatalogMode = z.infer<typeof WixCatalogModeSchema>;

export const WixCatalogVersionCodeSchema = z.enum(["V1_CATALOG", "V3_CATALOG"]);
export type WixCatalogVersionCode = z.infer<typeof WixCatalogVersionCodeSchema>;

export const WixCatalogVersionResponseSchema = z.object({
  catalogVersion: WixCatalogVersionCodeSchema,
});
export type WixCatalogVersionResponse = z.infer<typeof WixCatalogVersionResponseSchema>;

export const WixMediaItemSchema = z.object({
  url: MediaUrlSchema,
  altText: z.string().trim().max(255).optional(),
});
export type WixMediaItem = z.infer<typeof WixMediaItemSchema>;

export const WixV3HandleSchema = z
  .string()
  .trim()
  .min(1, "Handle is required")
  .max(100, "Handle must be at most 100 characters")
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Handle must be lowercase alphanumeric kebab-case");
export type WixV3Handle = z.infer<typeof WixV3HandleSchema>;

export function skuToWixHandle(sku: string): WixV3Handle {
  const normalized = sku
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 100)
    .replace(/-+$/, "");

  const parsed = WixV3HandleSchema.safeParse(normalized);
  if (!parsed.success) {
    throw new Error(`SKU "${sku}" cannot be normalized into a valid Wix V3 handle`);
  }

  return parsed.data;
}

// --- Wix Catalog V1 DTOs ---

export const WixV1PriceDataSchema = z.object({
  price: z.number().finite().positive("Price must be greater than 0"),
  currency: CurrencyCodeSchema,
});

export const WixV1CreateProductRequestSchema = z.object({
  product: z.object({
    name: z.string().trim().min(1).max(160),
    productType: z.literal("physical"),
    priceData: WixV1PriceDataSchema,
    description: z.string().trim().max(5000),
    sku: SkuSchema,
    visible: z.boolean().default(true),
    manageVariants: z.literal(false).default(false),
    media: z
      .object({
        items: z.array(WixMediaItemSchema).max(20),
      })
      .optional(),
  }),
});
export type WixV1CreateProductRequest = z.infer<typeof WixV1CreateProductRequestSchema>;

export const WixV1ProductResponseSchema = z.object({
  product: z.object({
    id: z.string().trim().min(1),
    name: z.string().trim().min(1),
    sku: SkuSchema,
    priceData: WixV1PriceDataSchema,
    visible: z.boolean(),
    lastUpdated: z.iso.datetime().optional(),
  }),
});
export type WixV1ProductResponse = z.infer<typeof WixV1ProductResponseSchema>;

export const WixV1InventoryUpdateRequestSchema = z.object({
  inventoryItem: z.object({
    trackQuantity: z.boolean().default(true),
    quantity: z.int().nonnegative("Quantity must be 0 or greater"),
    inStock: z.boolean(),
  }),
});
export type WixV1InventoryUpdateRequest = z.infer<typeof WixV1InventoryUpdateRequestSchema>;

export const WixV1InventoryUpdateResponseSchema = z.object({
  inventoryItem: z.object({
    id: z.string().trim().min(1),
    productId: z.string().trim().min(1),
    trackQuantity: z.boolean(),
    quantity: z.int().nonnegative(),
    inStock: z.boolean(),
  }),
});
export type WixV1InventoryUpdateResponse = z.infer<typeof WixV1InventoryUpdateResponseSchema>;

// --- Wix Catalog V3 DTOs ---

export const WixV3PriceSchema = z.object({
  amount: z
    .string()
    .trim()
    .regex(/^\d+(?:\.\d{1,2})?$/, "Price amount must be a decimal string with up to 2 decimals"),
  currency: CurrencyCodeSchema,
});

export const WixV3InventoryInputSchema = z.object({
  trackQuantity: z.boolean().default(true),
  quantity: z.int().nonnegative("Quantity must be 0 or greater"),
  inStock: z.boolean(),
});
export type WixV3InventoryInput = z.infer<typeof WixV3InventoryInputSchema>;

export const WixV3CreateProductWithInventoryRequestSchema = z.object({
  product: z.object({
    name: z.string().trim().min(1).max(160),
    handle: WixV3HandleSchema,
    productType: z.literal("PHYSICAL"),
    description: z.string().trim().max(5000),
    sku: SkuSchema,
    price: WixV3PriceSchema,
    visible: z.boolean().default(true),
    media: z
      .object({
        items: z.array(WixMediaItemSchema).max(20),
      })
      .optional(),
  }),
  inventory: WixV3InventoryInputSchema,
});
export type WixV3CreateProductWithInventoryRequest = z.infer<
  typeof WixV3CreateProductWithInventoryRequestSchema
>;

export const WixV3ProductWithInventoryResponseSchema = z.object({
  product: z.object({
    id: z.string().trim().min(1),
    name: z.string().trim().min(1),
    handle: WixV3HandleSchema,
    sku: SkuSchema,
    visible: z.boolean(),
    updatedDate: z.iso.datetime().optional(),
  }),
  inventory: z.object({
    id: z.string().trim().min(1),
    productId: z.string().trim().min(1),
    trackQuantity: z.boolean(),
    quantity: z.int().nonnegative(),
    inStock: z.boolean(),
  }),
});
export type WixV3ProductWithInventoryResponse = z.infer<
  typeof WixV3ProductWithInventoryResponseSchema
>;

// --- Sync Audit Event DTO ---

export const SyncEventStatusSchema = z.enum(["SUCCESS", "FAILED"]);
export type SyncEventStatus = z.infer<typeof SyncEventStatusSchema>;

export const SyncEventSchema = z.object({
  id: z.uuid(),
  listingId: z.uuid(),
  catalogVersion: WixCatalogModeSchema,
  status: SyncEventStatusSchema,
  httpStatus: z.int().min(100).max(599).nullable(),
  retryCount: z.int().nonnegative(),
  errorMessage: z.string().nullable(),
  createdAt: z.iso.datetime(),
});
export type SyncEvent = z.infer<typeof SyncEventSchema>;
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm --filter @salvage/types test`
Expected: PASS (`wix.test.ts` 5/5, `listing.test.ts` 6/6, `index.test.ts` 1/1).

- [ ] **Step 5: Commit**

```bash
git add packages/types/src/wix.ts packages/types/src/wix.test.ts
git commit -m "feat(types): add Wix Catalog V1/V3 DTOs and sync event schemas (#5)"
```

---

### Task 3: Validation Helpers (`parseListing`, `safeParseListing`, `validateForWixSync`) & Package Barrel (`index.ts`)

**Files:**

- Create: `packages/types/src/validation.ts`
- Test: `packages/types/src/validation.test.ts`
- Modify: `packages/types/src/index.ts`
- Modify: `packages/types/src/index.test.ts`

**Interfaces:**

- Consumes: `ListingSchema`, `Listing`, `MediaUrlSchema` from `./listing.js` (Task 1); `skuToWixHandle` from `./wix.js` (Task 2).
- Produces:
  - `ValidationFieldError` (`{ readonly field: string; readonly message: string; readonly code: string }`)
  - `ValidationResult<T>` discriminated union
  - `WixSyncReadyListingSchema`, `WixSyncReadyListing`
  - `formatZodErrors(error: z.ZodError): ValidationFieldError[]`
  - `parseListing(input: unknown): Listing`
  - `safeParseListing(input: unknown): ValidationResult<Listing>`
  - `validateForWixSync(input: unknown): ValidationResult<WixSyncReadyListing>`
  - Full barrel exports in `packages/types/src/index.ts`.

- [ ] **Step 1: Write the failing unit tests for `validation.ts`**

Create `packages/types/src/validation.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { ZodError } from "zod";
import { parseListing, safeParseListing, validateForWixSync } from "./validation.js";

const SYNC_READY_LISTING = {
  id: "550e8400-e29b-41d4-a716-446655440000",
  sku: "ANT-1890-CHAIR-01",
  title: "Victorian Mahogany Side Chair",
  description: "Restored 19th-century mahogany side chair with carved splat back.",
  price: 425.5,
  currency: "USD",
  dimensions: {
    width: 19.5,
    height: 36,
    depth: 18,
    unit: "IN" as const,
  },
  conditionGrade: "VERY_GOOD" as const,
  periodEra: "Victorian (1837-1901)",
  mediaUrls: ["https://cdn.example.com/items/chair-01-front.jpg"],
  syncStatus: "READY" as const,
  wixProductId: null,
  lastSyncedAt: null,
};

describe("listing validation helpers", () => {
  it("parseListing returns canonical listing for valid input and throws ZodError on invalid input", () => {
    const parsed = parseListing(SYNC_READY_LISTING);
    expect(parsed.sku).toBe("ANT-1890-CHAIR-01");

    expect(() => parseListing({ title: "" })).toThrow(ZodError);
  });

  it("safeParseListing returns structured field errors for invalid payloads", () => {
    const valid = safeParseListing(SYNC_READY_LISTING);
    expect(valid.valid).toBe(true);
    if (valid.valid) {
      expect(valid.errors).toEqual([]);
      expect(valid.data.id).toBe(SYNC_READY_LISTING.id);
    }

    const invalid = safeParseListing({
      ...SYNC_READY_LISTING,
      price: -5,
      dimensions: { ...SYNC_READY_LISTING.dimensions, width: 0 },
    });
    expect(invalid.valid).toBe(false);
    if (!invalid.valid) {
      const fields = invalid.errors.map((err) => err.field);
      expect(fields).toContain("price");
      expect(fields).toContain("dimensions.width");
    }
  });

  it("validateForWixSync accepts a publish-ready listing", () => {
    const result = validateForWixSync(SYNC_READY_LISTING);
    expect(result.valid).toBe(true);
    if (result.valid) {
      expect(result.data.mediaUrls.length).toBeGreaterThanOrEqual(1);
    }
  });

  it("validateForWixSync flags missing media, short description, and short title even when canonical DRAFT is valid", () => {
    const draftListing = {
      ...SYNC_READY_LISTING,
      title: "Hi",
      description: "Short",
      mediaUrls: [],
      syncStatus: "DRAFT" as const,
    };

    // Valid as a staged canonical draft
    expect(safeParseListing(draftListing).valid).toBe(true);

    // Rejected for Wix publishing with actionable field-level errors
    const syncCheck = validateForWixSync(draftListing);
    expect(syncCheck.valid).toBe(false);
    if (!syncCheck.valid) {
      const fields = syncCheck.errors.map((err) => err.field);
      expect(fields).toContain("title");
      expect(fields).toContain("description");
      expect(fields).toContain("mediaUrls");
      for (const err of syncCheck.errors) {
        expect(err.message.length).toBeGreaterThan(0);
        expect(err.code.length).toBeGreaterThan(0);
      }
    }
  });

  it("validateForWixSync returns root field error for non-object inputs", () => {
    const result = validateForWixSync(null);
    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.errors[0]?.field).toBe("root");
    }
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @salvage/types test`
Expected: FAIL with module resolution error (`Failed to resolve import "./validation.js"`).

- [ ] **Step 3: Implement `packages/types/src/validation.ts` and wire barrel `packages/types/src/index.ts`**

Create `packages/types/src/validation.ts`:

```ts
import { z } from "zod";
import { ListingSchema, MediaUrlSchema, type Listing } from "./listing.js";
import { skuToWixHandle } from "./wix.js";

export interface ValidationFieldError {
  readonly field: string;
  readonly message: string;
  readonly code: string;
}

export type ValidationResult<T> =
  | { readonly valid: true; readonly data: T; readonly errors: readonly [] }
  | { readonly valid: false; readonly errors: readonly ValidationFieldError[] };

export const WixSyncReadyListingSchema = ListingSchema.extend({
  title: z
    .string()
    .trim()
    .min(3, "Title must be at least 3 characters for Wix publishing")
    .max(160, "Title must be at most 160 chars"),
  description: z
    .string()
    .trim()
    .min(10, "Description must be at least 10 characters for Wix publishing")
    .max(5000, "Description must be at most 5000 chars"),
  mediaUrls: z
    .array(MediaUrlSchema)
    .min(1, "At least one media URL is required for Wix publishing")
    .max(20, "At most 20 media URLs are allowed"),
}).superRefine((listing, ctx) => {
  try {
    skuToWixHandle(listing.sku);
  } catch (error) {
    ctx.addIssue({
      code: "custom",
      path: ["sku"],
      message:
        error instanceof Error
          ? error.message
          : "SKU cannot be converted into a valid Wix V3 handle",
    });
  }
});
export type WixSyncReadyListing = z.infer<typeof WixSyncReadyListingSchema>;

export function formatZodErrors(error: z.ZodError): ValidationFieldError[] {
  return error.issues.map((issue) => ({
    field: issue.path.length > 0 ? issue.path.map(String).join(".") : "root",
    message: issue.message,
    code: issue.code,
  }));
}

export function parseListing(input: unknown): Listing {
  return ListingSchema.parse(input);
}

export function safeParseListing(input: unknown): ValidationResult<Listing> {
  const parsed = ListingSchema.safeParse(input);
  if (parsed.success) {
    return { valid: true, data: parsed.data, errors: [] };
  }

  return { valid: false, errors: formatZodErrors(parsed.error) };
}

export function validateForWixSync(input: unknown): ValidationResult<WixSyncReadyListing> {
  const parsed = WixSyncReadyListingSchema.safeParse(input);
  if (parsed.success) {
    return { valid: true, data: parsed.data, errors: [] };
  }

  return { valid: false, errors: formatZodErrors(parsed.error) };
}
```

Update `packages/types/src/index.ts`:

```ts
export interface WorkspacePackageInfo {
  readonly name: string;
  readonly ready: boolean;
}

export const TYPES_PACKAGE_INFO: WorkspacePackageInfo = {
  name: "@salvage/types",
  ready: true,
};

export * from "./listing.js";
export * from "./wix.js";
export * from "./validation.js";
```

Update `packages/types/src/index.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { TYPES_PACKAGE_INFO, parseListing, skuToWixHandle, validateForWixSync } from "./index.js";

describe("@salvage/types public exports", () => {
  it("exports workspace package info and validation/helper entrypoints", () => {
    expect(TYPES_PACKAGE_INFO).toEqual({
      name: "@salvage/types",
      ready: true,
    });
    expect(typeof parseListing).toBe("function");
    expect(typeof validateForWixSync).toBe("function");
    expect(skuToWixHandle("ANT-001")).toBe("ant-001");
  });
});
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm --filter @salvage/types test`
Expected: PASS across all 4 test files (`listing.test.ts`, `wix.test.ts`, `validation.test.ts`, `index.test.ts`, `17` tests passing).

- [ ] **Step 5: Commit**

```bash
git add packages/types/src/validation.ts packages/types/src/validation.test.ts packages/types/src/index.ts packages/types/src/index.test.ts
git commit -m "feat(types): add parseListing, validateForWixSync, and barrel exports (#5)"
```

---

### Task 4: Wire Downstream Workspace Contracts & Run Full Verification Gate

**Files:**

- Modify: `packages/db/src/index.ts`
- Modify: `packages/wix-mock/src/index.ts`
- Modify: `packages/wix-client/src/index.ts`
- Modify: `packages/ui/src/index.ts`
- Modify: `apps/storefront/src/index.ts`
- Modify: `apps/dealer-portal/src/index.ts`

**Interfaces:**

- Consumes: Domain types and helpers exported from `@salvage/types` (Tasks 1–3).
- Produces: Compile-time type coupling across all 6 dependent workspaces so modifying any field in `packages/types` immediately fails `pnpm typecheck` / `pnpm build` across dependent packages.

- [ ] **Step 1: Wire domain contract imports from `@salvage/types` into all 6 downstream workspace placeholders**

Update `packages/db/src/index.ts`:

```ts
import type {
  CreateListingInput,
  Listing,
  SyncEvent,
  SyncStatus,
  WorkspacePackageInfo,
} from "@salvage/types";

export const DB_PACKAGE_INFO: WorkspacePackageInfo = {
  name: "@salvage/db",
  ready: true,
};

export interface ListingRepositoryContract {
  findBySku(sku: Listing["sku"]): Promise<Listing | null>;
  create(input: CreateListingInput): Promise<Listing>;
  updateSyncStatus(
    id: Listing["id"],
    status: SyncStatus,
    wixProductId?: string | null,
  ): Promise<Listing>;
  recordSyncEvent(event: Omit<SyncEvent, "id" | "createdAt">): Promise<SyncEvent>;
}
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
```

Update `packages/wix-client/src/index.ts`:

```ts
import {
  validateForWixSync,
  type Listing,
  type ValidationResult,
  type WixCatalogMode,
  type WixSyncReadyListing,
  type WixV3ProductWithInventoryResponse,
  type WorkspacePackageInfo,
} from "@salvage/types";

export const WIX_CLIENT_PACKAGE_INFO: WorkspacePackageInfo = {
  name: "@salvage/wix-client",
  ready: true,
};

export function preflightListingForWix(listing: Listing): ValidationResult<WixSyncReadyListing> {
  return validateForWixSync(listing);
}

export interface WixClientContract {
  detectCatalogVersion(): Promise<WixCatalogMode>;
  upsertListing(listing: Listing): Promise<WixV3ProductWithInventoryResponse["product"]>;
}
```

Update `packages/ui/src/index.ts`:

```ts
import type {
  Listing,
  SyncStatus,
  ValidationFieldError,
  WorkspacePackageInfo,
} from "@salvage/types";

export const UI_PACKAGE_INFO: WorkspacePackageInfo = {
  name: "@salvage/ui",
  ready: true,
};

export interface ListingCardProps {
  readonly listing: Pick<
    Listing,
    | "sku"
    | "title"
    | "price"
    | "currency"
    | "periodEra"
    | "dimensions"
    | "conditionGrade"
    | "mediaUrls"
  >;
}

export interface SyncStatusBadgeProps {
  readonly status: SyncStatus;
  readonly lastSyncedAt: Listing["lastSyncedAt"];
}

export interface ValidationAlertListProps {
  readonly errors: readonly ValidationFieldError[];
}
```

Update `apps/storefront/src/index.ts`:

```ts
import { DB_PACKAGE_INFO } from "@salvage/db";
import type { Listing, WorkspacePackageInfo } from "@salvage/types";
import { UI_PACKAGE_INFO, type ListingCardProps } from "@salvage/ui";

export const STOREFRONT_APP_INFO: WorkspacePackageInfo = {
  name: "@salvage/storefront",
  ready: DB_PACKAGE_INFO.ready && UI_PACKAGE_INFO.ready,
};

export function toStorefrontCardProps(listing: Listing): ListingCardProps {
  return {
    listing: {
      sku: listing.sku,
      title: listing.title,
      price: listing.price,
      currency: listing.currency,
      periodEra: listing.periodEra,
      dimensions: listing.dimensions,
      conditionGrade: listing.conditionGrade,
      mediaUrls: listing.mediaUrls,
    },
  };
}
```

Update `apps/dealer-portal/src/index.ts`:

```ts
import { DB_PACKAGE_INFO } from "@salvage/db";
import type {
  CreateListingInput,
  Listing,
  ValidationResult,
  WixSyncReadyListing,
  WorkspacePackageInfo,
} from "@salvage/types";
import { UI_PACKAGE_INFO } from "@salvage/ui";
import { WIX_CLIENT_PACKAGE_INFO, preflightListingForWix } from "@salvage/wix-client";

export const DEALER_PORTAL_APP_INFO: WorkspacePackageInfo = {
  name: "@salvage/dealer-portal",
  ready: DB_PACKAGE_INFO.ready && UI_PACKAGE_INFO.ready && WIX_CLIENT_PACKAGE_INFO.ready,
};

export type DealerListingDraft = CreateListingInput;

export function checkDealerListingReadiness(
  listing: Listing,
): ValidationResult<WixSyncReadyListing> {
  return preflightListingForWix(listing);
}
```

- [ ] **Step 2: Format touched files and run full verification gate**

Run:

```bash
pnpm exec prettier --write packages/types/src packages/db/src/index.ts packages/wix-mock/src/index.ts packages/wix-client/src/index.ts packages/ui/src/index.ts apps/storefront/src/index.ts apps/dealer-portal/src/index.ts
pnpm run build
pnpm run typecheck
pnpm run lint
pnpm run test
```

Expected:

- `pnpm run build`: Exit `0` (`7 successful, 7 total`)
- `pnpm run typecheck`: Exit `0` (`11 successful, 11 total` + `scripts/tsconfig.json`)
- `pnpm run lint`: Exit `0` (`11 successful, 11 total` + `scripts/`)
- `pnpm run test`: Exit `0` (all 7 workspaces including all `@salvage/types` unit tests + `18/18` infra tests)

- [ ] **Step 3: Commit**

```bash
git add packages/db/src/index.ts packages/wix-mock/src/index.ts packages/wix-client/src/index.ts packages/ui/src/index.ts apps/storefront/src/index.ts apps/dealer-portal/src/index.ts
git commit -m "feat(workspaces): wire @salvage/types domain contracts across downstream packages (#5)"
```
