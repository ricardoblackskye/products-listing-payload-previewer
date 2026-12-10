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
