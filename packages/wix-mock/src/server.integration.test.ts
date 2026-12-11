import {
  WixCatalogVersionResponseSchema,
  WixV1InventoryUpdateResponseSchema,
  WixV1ProductResponseSchema,
  WixV3ProductWithInventoryResponseSchema,
} from "@salvage/types";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createWixMockServer, type WixMockServerHandle } from "./index.js";

interface ErrorEnvelope {
  readonly code: string;
  readonly message?: string;
  readonly details?: unknown[];
}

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
    expect(((await missing.json()) as ErrorEnvelope).code).toBe("UNAUTHORIZED");

    mockServer.configure({
      expectedApiKey: "expected-key",
      expectedSiteId: "expected-site",
      expectedAccountId: "expected-account",
    });

    const wrong = await fetch(`${baseUrl}/stores/v1/catalog/version`, {
      headers: AUTH_HEADERS,
    });
    expect(wrong.status).toBe(401);
    expect(((await wrong.json()) as ErrorEnvelope).code).toBe("UNAUTHORIZED");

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
    expect(((await v1InV3.json()) as ErrorEnvelope).code).toBe("CATALOG_VERSION_MISMATCH");

    // Switch to V1 via admin endpoint
    const cfgRes = await fetch(`${baseUrl}/__admin/config`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ mode: "V1" }),
    });
    expect(cfgRes.status).toBe(200);

    const verRes = await fetch(`${baseUrl}/stores/v1/catalog/version`, { headers: AUTH_HEADERS });
    expect(verRes.status).toBe(200);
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
    expect(((await v3InV1.json()) as ErrorEnvelope).code).toBe("CATALOG_VERSION_MISMATCH");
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
    expect(stateRes.status).toBe(200);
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
    expect(((await r1.json()) as ErrorEnvelope).code).toBe("TOO_MANY_REQUESTS");

    const r2 = await fetch(`${baseUrl}/stores/v3/products/with-inventory`, {
      method: "POST",
      headers: AUTH_HEADERS,
      body: JSON.stringify(V3_PAYLOAD),
    });
    expect(r2.status).toBe(429);
    expect(((await r2.json()) as ErrorEnvelope).code).toBe("TOO_MANY_REQUESTS");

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

  it("exposes health status and returns 404 for unknown products and routes", async () => {
    const healthRes = await fetch(`${baseUrl}/health`);
    expect(healthRes.status).toBe(200);
    expect(await healthRes.json()).toEqual({ status: "ok", catalogMode: "V3" });

    const missingHandle = await fetch(`${baseUrl}/stores/v3/products/by-handle/non-existent`, {
      headers: AUTH_HEADERS,
    });
    expect(missingHandle.status).toBe(404);
    expect(((await missingHandle.json()) as ErrorEnvelope).code).toBe("PRODUCT_NOT_FOUND");

    const unknownV3Route = await fetch(`${baseUrl}/stores/v3/unknown-endpoint`, {
      headers: AUTH_HEADERS,
    });
    expect(unknownV3Route.status).toBe(404);
    expect(((await unknownV3Route.json()) as ErrorEnvelope).code).toBe("NOT_FOUND");

    mockServer.configure({ mode: "V1" });
    const missingSku = await fetch(`${baseUrl}/stores/v1/products/by-sku/MISSING-SKU`, {
      headers: AUTH_HEADERS,
    });
    expect(missingSku.status).toBe(404);
    expect(((await missingSku.json()) as ErrorEnvelope).code).toBe("PRODUCT_NOT_FOUND");

    const unknownRoute = await fetch(`${baseUrl}/unknown/route`);
    expect(unknownRoute.status).toBe(404);
    expect(((await unknownRoute.json()) as ErrorEnvelope).code).toBe("NOT_FOUND");
  });

  it("returns 400 with structured error envelopes for malformed JSON, invalid admin config, and invalid payloads", async () => {
    const malformedRes = await fetch(`${baseUrl}/stores/v3/products/with-inventory`, {
      method: "POST",
      headers: AUTH_HEADERS,
      body: "{not-valid-json",
    });
    expect(malformedRes.status).toBe(400);
    expect(((await malformedRes.json()) as ErrorEnvelope).code).toBe("INVALID_JSON");

    const badAdminRes = await fetch(`${baseUrl}/__admin/config`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ mode: "V2" }),
    });
    expect(badAdminRes.status).toBe(400);
    expect(((await badAdminRes.json()) as ErrorEnvelope).code).toBe("INVALID_ADMIN_CONFIG");

    const badV3Res = await fetch(`${baseUrl}/stores/v3/products/with-inventory`, {
      method: "POST",
      headers: AUTH_HEADERS,
      body: JSON.stringify({ product: {} }),
    });
    expect(badV3Res.status).toBe(400);
    const badV3Body = (await badV3Res.json()) as ErrorEnvelope;
    expect(badV3Body.code).toBe("VALIDATION_ERROR");
    expect(Array.isArray(badV3Body.details)).toBe(true);
    expect(badV3Body.details?.length).toBeGreaterThan(0);

    mockServer.configure({ mode: "V1" });

    const badV1ProductRes = await fetch(`${baseUrl}/stores/v1/products`, {
      method: "POST",
      headers: AUTH_HEADERS,
      body: JSON.stringify({ product: {} }),
    });
    expect(badV1ProductRes.status).toBe(400);
    const badV1ProductBody = (await badV1ProductRes.json()) as ErrorEnvelope;
    expect(badV1ProductBody.code).toBe("VALIDATION_ERROR");
    expect(Array.isArray(badV1ProductBody.details)).toBe(true);
    expect(badV1ProductBody.details?.length).toBeGreaterThan(0);

    const badV1InvRes = await fetch(`${baseUrl}/stores/v2/inventoryItems/any-product-id`, {
      method: "PATCH",
      headers: AUTH_HEADERS,
      body: JSON.stringify({ inventoryItem: { quantity: -5 } }),
    });
    expect(badV1InvRes.status).toBe(400);
    const badV1InvBody = (await badV1InvRes.json()) as ErrorEnvelope;
    expect(badV1InvBody.code).toBe("VALIDATION_ERROR");
    expect(Array.isArray(badV1InvBody.details)).toBe(true);
    expect(badV1InvBody.details?.length).toBeGreaterThan(0);
  });

  it("supports live Wix V3 provision version, products-with-inventory, query, and PATCH by ID", async () => {
    const verV3 = await fetch(`${baseUrl}/stores/v3/provision/version`, { headers: AUTH_HEADERS });
    expect(verV3.status).toBe(200);
    expect(WixCatalogVersionResponseSchema.parse(await verV3.json())).toEqual({
      catalogVersion: "V3_CATALOG",
    });

    const liveV3Payload = {
      product: {
        name: "Salvaged 1895 Paneled Oak Entry Door",
        productType: "PHYSICAL",
        slug: "slv-1895-door-001",
        description: "Architectural salvage solid oak door with original brass hardware.",
        visible: true,
        variantsInfo: {
          variants: [
            {
              sku: "SLV-1895-DOOR-001",
              price: { actualPrice: { amount: "1250.00" } },
              inventoryItem: { trackQuantity: true, quantity: 1, inStock: true },
            },
          ],
        },
        media: {
          itemsInfo: {
            items: [
              {
                url: "https://images.salvagehub.example/door.jpg",
                altText: "Salvaged 1895 Paneled Oak Entry Door (1)",
              },
            ],
          },
        },
      },
    };

    const badLiveV3 = await fetch(`${baseUrl}/stores/v3/products-with-inventory`, {
      method: "POST",
      headers: AUTH_HEADERS,
      body: JSON.stringify({ product: { name: "", productType: "DIGITAL" } }),
    });
    expect(badLiveV3.status).toBe(400);
    expect(((await badLiveV3.json()) as ErrorEnvelope).code).toBe("VALIDATION_ERROR");

    const createdRes = await fetch(`${baseUrl}/stores/v3/products-with-inventory`, {
      method: "POST",
      headers: AUTH_HEADERS,
      body: JSON.stringify(liveV3Payload),
    });
    expect(createdRes.status).toBe(201);
    const createdBody = (await createdRes.json()) as {
      product: {
        id: string;
        name: string;
        slug: string;
        visible: boolean;
        updatedDate: string;
        variantsInfo: {
          variants: Array<{
            id: string;
            sku: string;
            price: { actualPrice: { amount: string } };
            inventoryItem: {
              id: string;
              productId: string;
              trackQuantity: boolean;
              quantity: number;
              inStock: boolean;
            };
          }>;
        };
      };
    };
    expect(createdBody.product.id).toMatch(/^wix-v3-prod-/);
    expect(createdBody.product.slug).toBe("slv-1895-door-001");
    expect(createdBody.product.variantsInfo.variants[0]?.sku).toBe("SLV-1895-DOOR-001");
    expect(createdBody.product.variantsInfo.variants[0]?.price.actualPrice.amount).toBe("1250.00");
    expect(createdBody.product.variantsInfo.variants[0]?.inventoryItem.quantity).toBe(1);

    // Query by slug ($eq and direct) and by SKU
    const queryBySlug = await fetch(`${baseUrl}/stores/v3/products/query`, {
      method: "POST",
      headers: AUTH_HEADERS,
      body: JSON.stringify({ query: { filter: { slug: { $eq: "slv-1895-door-001" } } } }),
    });
    expect(queryBySlug.status).toBe(200);
    const slugQueryBody = (await queryBySlug.json()) as { products: Array<{ id: string }> };
    expect(slugQueryBody.products).toHaveLength(1);
    expect(slugQueryBody.products[0]?.id).toBe(createdBody.product.id);

    const queryBySku = await fetch(`${baseUrl}/stores/v3/products/query`, {
      method: "POST",
      headers: AUTH_HEADERS,
      body: JSON.stringify({
        query: { filter: { "variantsInfo.variants.sku": "SLV-1895-DOOR-001" } },
      }),
    });
    expect(queryBySku.status).toBe(200);
    const skuQueryBody = (await queryBySku.json()) as { products: Array<{ id: string }> };
    expect(skuQueryBody.products).toHaveLength(1);
    expect(skuQueryBody.products[0]?.id).toBe(createdBody.product.id);

    const queryMissing = await fetch(`${baseUrl}/stores/v3/products/query`, {
      method: "POST",
      headers: AUTH_HEADERS,
      body: JSON.stringify({ query: { filter: { slug: "non-existent-slug" } } }),
    });
    expect(queryMissing.status).toBe(200);
    expect(await queryMissing.json()).toEqual({ products: [] });

    // PATCH by productId
    const patchRes = await fetch(`${baseUrl}/stores/v3/products/${createdBody.product.id}`, {
      method: "PATCH",
      headers: AUTH_HEADERS,
      body: JSON.stringify({
        product: {
          ...liveV3Payload.product,
          name: "Salvaged 1895 Oak Door (Patched)",
          variantsInfo: {
            variants: [
              {
                sku: "SLV-1895-DOOR-001",
                price: { actualPrice: { amount: "1395.50" } },
                inventoryItem: { trackQuantity: true, quantity: 3, inStock: true },
              },
            ],
          },
        },
      }),
    });
    expect(patchRes.status).toBe(200);
    const patchedBody = (await patchRes.json()) as typeof createdBody;
    expect(patchedBody.product.id).toBe(createdBody.product.id);
    expect(patchedBody.product.name).toBe("Salvaged 1895 Oak Door (Patched)");
    expect(patchedBody.product.variantsInfo.variants[0]?.price.actualPrice.amount).toBe("1395.50");
    expect(patchedBody.product.variantsInfo.variants[0]?.inventoryItem.quantity).toBe(3);

    const patchMissing = await fetch(`${baseUrl}/stores/v3/products/wix-v3-prod-missing`, {
      method: "PATCH",
      headers: AUTH_HEADERS,
      body: JSON.stringify(liveV3Payload),
    });
    expect(patchMissing.status).toBe(404);
    expect(((await patchMissing.json()) as ErrorEnvelope).code).toBe("PRODUCT_NOT_FOUND");
  });

  it("supports live Wix V1 provision version, products query, and /product/:id inventoryItems PATCH", async () => {
    mockServer.configure({ mode: "V1" });

    const verV1 = await fetch(`${baseUrl}/stores/v3/provision/version`, { headers: AUTH_HEADERS });
    expect(verV1.status).toBe(200);
    expect(WixCatalogVersionResponseSchema.parse(await verV1.json())).toEqual({
      catalogVersion: "V1_CATALOG",
    });

    // V3 live endpoints return 403 in V1 mode
    const liveV3InV1 = await fetch(`${baseUrl}/stores/v3/products/query`, {
      method: "POST",
      headers: AUTH_HEADERS,
      body: JSON.stringify({ query: {} }),
    });
    expect(liveV3InV1.status).toBe(403);
    expect(((await liveV3InV1.json()) as ErrorEnvelope).code).toBe("CATALOG_VERSION_MISMATCH");

    const createRes = await fetch(`${baseUrl}/stores/v1/products`, {
      method: "POST",
      headers: AUTH_HEADERS,
      body: JSON.stringify(V1_PAYLOAD),
    });
    expect(createRes.status).toBe(201);
    const created = WixV1ProductResponseSchema.parse(await createRes.json());

    // Query with JSON-stringified filter
    const queryStrRes = await fetch(`${baseUrl}/stores/v1/products/query`, {
      method: "POST",
      headers: AUTH_HEADERS,
      body: JSON.stringify({ query: { filter: JSON.stringify({ sku: "SLV-1925-LAMP-002" }) } }),
    });
    expect(queryStrRes.status).toBe(200);
    const queryStrBody = (await queryStrRes.json()) as {
      products: Array<{ id: string; sku: string }>;
    };
    expect(queryStrBody.products).toHaveLength(1);
    expect(queryStrBody.products[0]?.id).toBe(created.product.id);

    // Query with object $eq filter and missing SKU
    const queryMissingRes = await fetch(`${baseUrl}/stores/v1/products/query`, {
      method: "POST",
      headers: AUTH_HEADERS,
      body: JSON.stringify({ query: { filter: { sku: { $eq: "NO-SUCH-SKU" } } } }),
    });
    expect(queryMissingRes.status).toBe(200);
    expect(await queryMissingRes.json()).toEqual({ products: [] });

    // Inventory update via /stores/v2/inventoryItems/product/:productId
    const invRes = await fetch(
      `${baseUrl}/stores/v2/inventoryItems/product/${created.product.id}`,
      {
        method: "PATCH",
        headers: AUTH_HEADERS,
        body: JSON.stringify({
          inventoryItem: { trackQuantity: true, quantity: 5, inStock: true },
        }),
      },
    );
    expect(invRes.status).toBe(200);
    const invBody = WixV1InventoryUpdateResponseSchema.parse(await invRes.json());
    expect(invBody.inventoryItem.productId).toBe(created.product.id);
    expect(invBody.inventoryItem.quantity).toBe(5);
  });
});
