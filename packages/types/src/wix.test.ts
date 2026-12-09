import { describe, expect, it } from "vitest";
import {
  SyncEventSchema,
  WixCatalogVersionResponseSchema,
  WixV1CreateProductRequestSchema,
  WixV1InventoryUpdateRequestSchema,
  WixV1InventoryUpdateResponseSchema,
  WixV1ProductResponseSchema,
  WixV3CreateProductWithInventoryRequestSchema,
  WixV3PriceSchema,
  WixV3ProductWithInventoryResponseSchema,
  skuToWixHandle,
} from "./wix.js";

const VALID_SYNC_EVENT = {
  id: "660e8400-e29b-41d4-a716-446655440000",
  listingId: "550e8400-e29b-41d4-a716-446655440000",
  catalogVersion: "V3" as const,
  status: "FAILED" as const,
  httpStatus: 429,
  retryCount: 3,
  errorMessage: "Rate limit exceeded after 3 retries",
  createdAt: "2026-12-09T12:05:00Z",
};

const VALID_V1_PRODUCT = {
  name: "Victorian Mahogany Side Chair",
  productType: "physical" as const,
  priceData: { price: 425.5, currency: "USD" },
  description: "Restored 19th-century mahogany side chair.",
  sku: "ANT-1890-CHAIR-01",
  media: {
    items: [{ url: "https://cdn.example.com/chair.jpg", altText: "Front view" }],
  },
};

const VALID_V3_CREATE_REQUEST = {
  product: {
    name: "Victorian Mahogany Side Chair",
    handle: "ant-1890-chair-01",
    productType: "PHYSICAL" as const,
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
};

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
    expect(skuToWixHandle("A".repeat(120))).toBe("a".repeat(100));
    expect(skuToWixHandle(`${"a".repeat(99)}-b`)).toBe("a".repeat(99));
    expect(skuToWixHandle(`${"a".repeat(99)}---b`)).toBe("a".repeat(99));
    expect(() => skuToWixHandle("___")).toThrow(/cannot be normalized/i);
  });

  it("validates Wix Catalog V1 product and inventory request/response DTOs", () => {
    const createReq = WixV1CreateProductRequestSchema.parse({
      product: VALID_V1_PRODUCT,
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
    const v3Req = WixV3CreateProductWithInventoryRequestSchema.parse(VALID_V3_CREATE_REQUEST);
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

  it("requires positive V3 price amounts consistent with V1", () => {
    expect(WixV3PriceSchema.safeParse({ amount: "0", currency: "USD" }).success).toBe(false);
    expect(WixV3PriceSchema.safeParse({ amount: "0.00", currency: "USD" }).success).toBe(false);
    expect(WixV3PriceSchema.parse({ amount: "0.01", currency: "USD" }).amount).toBe("0.01");

    expect(
      WixV3CreateProductWithInventoryRequestSchema.safeParse({
        ...VALID_V3_CREATE_REQUEST,
        product: { ...VALID_V3_CREATE_REQUEST.product, price: { amount: "0.00", currency: "USD" } },
      }).success,
    ).toBe(false);
    expect(
      WixV3CreateProductWithInventoryRequestSchema.safeParse({
        ...VALID_V3_CREATE_REQUEST,
        product: { ...VALID_V3_CREATE_REQUEST.product, price: { amount: "0.01", currency: "USD" } },
      }).success,
    ).toBe(true);
  });

  it("rejects missing required fields with specific issue paths across V1, V3, and SyncEvent schemas", () => {
    const v1Root = WixV1CreateProductRequestSchema.safeParse({});
    expect(v1Root.success).toBe(false);
    if (!v1Root.success) {
      expect(v1Root.error.issues.map((issue) => issue.path.join("."))).toContain("product");
    }

    const v1Missing = WixV1CreateProductRequestSchema.safeParse({ product: {} });
    expect(v1Missing.success).toBe(false);
    if (!v1Missing.success) {
      const missingPaths = v1Missing.error.issues.map((issue) => issue.path.join("."));
      expect(missingPaths).toContain("product.name");
      expect(missingPaths).toContain("product.productType");
      expect(missingPaths).toContain("product.priceData");
      expect(missingPaths).toContain("product.description");
      expect(missingPaths).toContain("product.sku");
    }

    const v3Root = WixV3CreateProductWithInventoryRequestSchema.safeParse({});
    expect(v3Root.success).toBe(false);
    if (!v3Root.success) {
      const missingPaths = v3Root.error.issues.map((issue) => issue.path.join("."));
      expect(missingPaths).toContain("product");
      expect(missingPaths).toContain("inventory");
    }

    const v3Missing = WixV3CreateProductWithInventoryRequestSchema.safeParse({
      product: {},
      inventory: {},
    });
    expect(v3Missing.success).toBe(false);
    if (!v3Missing.success) {
      const missingPaths = v3Missing.error.issues.map((issue) => issue.path.join("."));
      expect(missingPaths).toContain("product.name");
      expect(missingPaths).toContain("product.handle");
      expect(missingPaths).toContain("product.productType");
      expect(missingPaths).toContain("product.description");
      expect(missingPaths).toContain("product.sku");
      expect(missingPaths).toContain("product.price");
      expect(missingPaths).toContain("inventory.quantity");
      expect(missingPaths).toContain("inventory.inStock");
    }

    const syncMissing = SyncEventSchema.safeParse({});
    expect(syncMissing.success).toBe(false);
    if (!syncMissing.success) {
      const missingPaths = syncMissing.error.issues.map((issue) => issue.path.join("."));
      expect(missingPaths).toContain("id");
      expect(missingPaths).toContain("listingId");
      expect(missingPaths).toContain("catalogVersion");
      expect(missingPaths).toContain("status");
      expect(missingPaths).toContain("httpStatus");
      expect(missingPaths).toContain("retryCount");
      expect(missingPaths).toContain("errorMessage");
      expect(missingPaths).toContain("createdAt");
    }
  });

  it("enforces inventory quantity boundaries and media item limits", () => {
    expect(
      WixV1InventoryUpdateRequestSchema.parse({
        inventoryItem: { quantity: 0, inStock: false },
      }).inventoryItem.quantity,
    ).toBe(0);
    expect(
      WixV1InventoryUpdateRequestSchema.safeParse({
        inventoryItem: { quantity: 1.5, inStock: true },
      }).success,
    ).toBe(false);

    expect(
      WixV3CreateProductWithInventoryRequestSchema.parse({
        ...VALID_V3_CREATE_REQUEST,
        inventory: { quantity: 0, inStock: false },
      }).inventory.quantity,
    ).toBe(0);
    expect(
      WixV3CreateProductWithInventoryRequestSchema.safeParse({
        ...VALID_V3_CREATE_REQUEST,
        inventory: { quantity: 1.5, inStock: true },
      }).success,
    ).toBe(false);

    const twentyMediaItems = Array.from({ length: 20 }, (_, index) => ({
      url: `https://cdn.example.com/item-${index}.jpg`,
    }));
    const twentyOneMediaItems = [
      ...twentyMediaItems,
      { url: "https://cdn.example.com/item-20.jpg" },
    ];

    expect(
      WixV1CreateProductRequestSchema.safeParse({
        product: { ...VALID_V1_PRODUCT, media: { items: twentyMediaItems } },
      }).success,
    ).toBe(true);
    expect(
      WixV1CreateProductRequestSchema.safeParse({
        product: { ...VALID_V1_PRODUCT, media: { items: twentyOneMediaItems } },
      }).success,
    ).toBe(false);

    expect(
      WixV3CreateProductWithInventoryRequestSchema.safeParse({
        ...VALID_V3_CREATE_REQUEST,
        product: { ...VALID_V3_CREATE_REQUEST.product, media: { items: twentyMediaItems } },
      }).success,
    ).toBe(true);
    expect(
      WixV3CreateProductWithInventoryRequestSchema.safeParse({
        ...VALID_V3_CREATE_REQUEST,
        product: { ...VALID_V3_CREATE_REQUEST.product, media: { items: twentyOneMediaItems } },
      }).success,
    ).toBe(false);
  });

  it("validates sync audit events and status/boundary constraints", () => {
    const event = SyncEventSchema.parse(VALID_SYNC_EVENT);
    expect(event.httpStatus).toBe(429);
    expect(event.retryCount).toBe(3);

    const successEvent = SyncEventSchema.parse({
      ...VALID_SYNC_EVENT,
      status: "SUCCESS",
      httpStatus: null,
      retryCount: 0,
      errorMessage: null,
    });
    expect(successEvent.status).toBe("SUCCESS");
    expect(successEvent.httpStatus).toBeNull();
    expect(successEvent.errorMessage).toBeNull();

    expect(SyncEventSchema.safeParse({ ...VALID_SYNC_EVENT, httpStatus: 100 }).success).toBe(true);
    expect(SyncEventSchema.safeParse({ ...VALID_SYNC_EVENT, httpStatus: 599 }).success).toBe(true);
    expect(SyncEventSchema.safeParse({ ...VALID_SYNC_EVENT, httpStatus: 99 }).success).toBe(false);
    expect(SyncEventSchema.safeParse({ ...VALID_SYNC_EVENT, httpStatus: 600 }).success).toBe(false);
    expect(SyncEventSchema.safeParse({ ...VALID_SYNC_EVENT, retryCount: -1 }).success).toBe(false);
  });
});
