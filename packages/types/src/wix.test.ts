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
