import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createWixMockServer, type WixMockServerHandle } from "@salvage/wix-mock";
import { skuToWixHandle, type Listing } from "@salvage/types";
import {
  createWixClient,
  createWixClientFromEnv,
  formatAuthorizationHeader,
  isLiveWixHost,
  resolveAuthScheme,
  resolveWireFormat,
  WixApiError,
  WixClientError,
  WixValidationError,
} from "./index.js";

const EXPECTED_API_KEY = "test-wix-key";
const EXPECTED_SITE_ID = "site-salvage-1";
const EXPECTED_ACCOUNT_ID = "acct-salvage-1";

const VALID_LISTING: Listing = {
  id: "550e8400-e29b-41d4-a716-446655440000",
  sku: "ANT-1890-CHAIR",
  title: "Victorian Mahogany Side Chair",
  description: "Restored 19th-century mahogany side chair with carved splat back.",
  price: 1200,
  currency: "USD",
  dimensions: {
    width: 19.5,
    height: 36,
    depth: 18,
    unit: "IN",
  },
  conditionGrade: "VERY_GOOD",
  periodEra: "Victorian (1837-1901)",
  mediaUrls: ["https://cdn.example.com/items/chair-01-front.jpg"],
  syncStatus: "READY",
  wixProductId: null,
  lastSyncedAt: null,
};

describe("@salvage/wix-client integration against @salvage/wix-mock", () => {
  let mock: WixMockServerHandle;
  let baseUrl: string;

  beforeAll(async () => {
    mock = createWixMockServer({
      mode: "V3",
      expectedApiKey: EXPECTED_API_KEY,
      expectedSiteId: EXPECTED_SITE_ID,
      expectedAccountId: EXPECTED_ACCOUNT_ID,
    });
    const started = await mock.start(0, "127.0.0.1");
    baseUrl = started.baseUrl;
  });

  beforeEach(() => {
    mock.reset();
    mock.configure({
      mode: "V3",
      throttle429Count: 0,
      retryAfterSeconds: 1,
      expectedApiKey: EXPECTED_API_KEY,
      expectedSiteId: EXPECTED_SITE_ID,
      expectedAccountId: EXPECTED_ACCOUNT_ID,
    });
  });

  afterAll(async () => {
    await mock.stop();
  });

  it("detects catalog version and caches per site until forceRefresh or cache clear", async () => {
    const client = createWixClient({
      apiKey: EXPECTED_API_KEY,
      siteId: EXPECTED_SITE_ID,
      accountId: EXPECTED_ACCOUNT_ID,
      baseUrl,
    });

    await expect(client.detectCatalogVersion()).resolves.toBe("V3");
    await expect(client.detectCatalogVersion()).resolves.toBe("V3");
    expect(mock.getState().requestCount).toBe(1);

    mock.configure({ mode: "V1" });
    await expect(client.detectCatalogVersion()).resolves.toBe("V3");
    expect(mock.getState().requestCount).toBe(1);

    await expect(client.detectCatalogVersion({ forceRefresh: true })).resolves.toBe("V1");
    expect(mock.getState().requestCount).toBe(2);

    mock.configure({ mode: "V3" });
    client.clearCatalogVersionCache();
    await expect(client.detectCatalogVersion()).resolves.toBe("V3");
    expect(mock.getState().requestCount).toBe(3);
  });

  it("creates and idempotently updates a listing with paired inventory in V3 mode", async () => {
    const client = createWixClient({
      apiKey: EXPECTED_API_KEY,
      siteId: EXPECTED_SITE_ID,
      accountId: EXPECTED_ACCOUNT_ID,
      baseUrl,
    });

    const first = await client.upsertListing(VALID_LISTING);
    expect(first.catalogVersion).toBe("V3");
    expect(first.created).toBe(true);
    expect(first.httpStatus).toBe(201);
    expect(first.handle).toBe(skuToWixHandle(VALID_LISTING.sku));
    expect(first.sku).toBe(VALID_LISTING.sku);
    expect(first.inventory.quantity).toBe(1);
    expect(first.inventory.inStock).toBe(true);
    expect(first.retryCount).toBe(0);

    const updated = await client.upsertListing(
      {
        ...VALID_LISTING,
        title: "Updated Victorian Mahogany Side Chair",
        price: 1450.5,
      },
      { quantity: 3 },
    );
    expect(updated.catalogVersion).toBe("V3");
    expect(updated.created).toBe(false);
    expect(updated.httpStatus).toBe(200);
    expect(updated.wixProductId).toBe(first.wixProductId);
    expect(updated.handle).toBe(first.handle);
    expect(updated.inventory.quantity).toBe(3);
    expect(updated.inventory.inStock).toBe(true);
    expect(updated.retryCount).toBe(0);

    const state = mock.getState();
    expect(state.products).toHaveLength(1);
    expect(state.inventoryItems).toHaveLength(1);
    expect(state.products[0]?.id).toBe(first.wixProductId);
    expect(state.products[0]?.name).toBe("Updated Victorian Mahogany Side Chair");
    expect(state.products[0]?.price).toBe(1450.5);
    expect(state.inventoryItems[0]?.productId).toBe(first.wixProductId);
    expect(state.inventoryItems[0]?.quantity).toBe(3);
    expect(state.inventoryItems[0]?.inStock).toBe(true);
  });

  it("creates, updates paired inventory, and idempotently re-syncs in V1 mode", async () => {
    mock.configure({ mode: "V1" });

    const client = createWixClient({
      apiKey: EXPECTED_API_KEY,
      siteId: EXPECTED_SITE_ID,
      accountId: EXPECTED_ACCOUNT_ID,
      baseUrl,
    });

    const first = await client.upsertListing(VALID_LISTING);
    expect(first.catalogVersion).toBe("V1");
    expect(first.created).toBe(true);
    expect(first.httpStatus).toBe(201);
    expect(first.sku).toBe(VALID_LISTING.sku);
    expect(first.inventory.quantity).toBe(1);
    expect(first.inventory.inStock).toBe(true);
    expect(first.retryCount).toBe(0);

    const updated = await client.upsertListing(
      {
        ...VALID_LISTING,
        title: "Updated V1 Victorian Mahogany Side Chair",
        price: 995.25,
      },
      { quantity: 0 },
    );
    expect(updated.catalogVersion).toBe("V1");
    expect(updated.created).toBe(false);
    expect(updated.httpStatus).toBe(200);
    expect(updated.wixProductId).toBe(first.wixProductId);
    expect(updated.inventory.quantity).toBe(0);
    expect(updated.inventory.inStock).toBe(false);
    expect(updated.retryCount).toBe(0);

    const state = mock.getState();
    expect(state.products).toHaveLength(1);
    expect(state.inventoryItems).toHaveLength(1);
    expect(state.products[0]?.catalogVersion).toBe("V1");
    expect(state.products[0]?.id).toBe(first.wixProductId);
    expect(state.products[0]?.name).toBe("Updated V1 Victorian Mahogany Side Chair");
    expect(state.products[0]?.price).toBe(995.25);
    expect(state.inventoryItems[0]?.productId).toBe(first.wixProductId);
    expect(state.inventoryItems[0]?.quantity).toBe(0);
    expect(state.inventoryItems[0]?.inStock).toBe(false);
  });

  it("automatically recovers from HTTP 429 rate limits using Retry-After", async () => {
    const sleepCalls: number[] = [];
    const client = createWixClient({
      apiKey: EXPECTED_API_KEY,
      siteId: EXPECTED_SITE_ID,
      accountId: EXPECTED_ACCOUNT_ID,
      baseUrl,
      retry: {
        maxRetries: 3,
        baseDelayMs: 250,
        maxDelayMs: 5_000,
        jitterRatio: 0.25,
        respectRetryAfter: true,
        random: () => 0.5,
        sleep: async (ms) => {
          sleepCalls.push(ms);
        },
      },
    });

    // Prime version cache so upsertListing hits both simulated 429s directly
    await expect(client.detectCatalogVersion()).resolves.toBe("V3");
    mock.configure({ throttle429Count: 2, retryAfterSeconds: 1 });

    const result = await client.upsertListing(VALID_LISTING);
    expect(result.created).toBe(true);
    expect(result.httpStatus).toBe(201);
    expect(result.retryCount).toBe(2);
    expect(sleepCalls).toEqual([1000, 1000]);

    const stateAfterUpsert = mock.getState();
    expect(stateAfterUpsert.remaining429Count).toBe(0);
    expect(stateAfterUpsert.products).toHaveLength(1);
    expect(stateAfterUpsert.inventoryItems).toHaveLength(1);

    // Also verify detectCatalogVersion recovers from 429 with Retry-After
    sleepCalls.length = 0;
    client.clearCatalogVersionCache();
    mock.configure({ throttle429Count: 1, retryAfterSeconds: 2 });

    await expect(client.detectCatalogVersion()).resolves.toBe("V3");
    expect(sleepCalls).toEqual([2000]);
    expect(mock.getState().remaining429Count).toBe(0);
  });

  it("handles 429 retry exhaustion, non-retryable 401, and preflight WixValidationError", async () => {
    const sleepCalls: number[] = [];
    const throttledClient = createWixClient({
      apiKey: EXPECTED_API_KEY,
      siteId: EXPECTED_SITE_ID,
      accountId: EXPECTED_ACCOUNT_ID,
      baseUrl,
      retry: {
        maxRetries: 2,
        baseDelayMs: 250,
        maxDelayMs: 5_000,
        jitterRatio: 0.25,
        respectRetryAfter: true,
        random: () => 0.5,
        sleep: async (ms) => {
          sleepCalls.push(ms);
        },
      },
    });

    await expect(throttledClient.detectCatalogVersion()).resolves.toBe("V3");
    mock.configure({ throttle429Count: 5, retryAfterSeconds: 1 });

    let exhaustedError: unknown;
    try {
      await throttledClient.upsertListing(VALID_LISTING);
    } catch (error) {
      exhaustedError = error;
    }

    expect(exhaustedError).toBeInstanceOf(WixApiError);
    if (exhaustedError instanceof WixApiError) {
      expect(exhaustedError.status).toBe(429);
      expect(exhaustedError.code).toBe("TOO_MANY_REQUESTS");
      expect(exhaustedError.retryCount).toBe(2);
      expect(exhaustedError.retryAfterSeconds).toBe(1);
    }
    expect(sleepCalls).toEqual([1000, 1000]);

    // Reset before testing non-retryable 401
    sleepCalls.length = 0;
    mock.reset();
    mock.configure({ throttle429Count: 0 });

    const unauthorizedClient = createWixClient({
      apiKey: "wrong-key",
      siteId: EXPECTED_SITE_ID,
      accountId: EXPECTED_ACCOUNT_ID,
      baseUrl,
      retry: {
        maxRetries: 3,
        random: () => 0.5,
        sleep: async (ms) => {
          sleepCalls.push(ms);
        },
      },
    });

    let authError: unknown;
    try {
      await unauthorizedClient.upsertListing(VALID_LISTING);
    } catch (error) {
      authError = error;
    }

    expect(authError).toBeInstanceOf(WixApiError);
    if (authError instanceof WixApiError) {
      expect(authError.status).toBe(401);
      expect(authError.code).toBe("UNAUTHORIZED");
      expect(authError.retryCount).toBe(0);
    }
    expect(sleepCalls).toHaveLength(0);
    expect(mock.getState().requestCount).toBe(1);

    // Reset before testing preflight WixValidationError
    mock.reset();
    const validClient = createWixClient({
      apiKey: EXPECTED_API_KEY,
      siteId: EXPECTED_SITE_ID,
      accountId: EXPECTED_ACCOUNT_ID,
      baseUrl,
      retry: {
        maxRetries: 3,
        random: () => 0.5,
        sleep: async (ms) => {
          sleepCalls.push(ms);
        },
      },
    });

    let validationError: unknown;
    try {
      await validClient.upsertListing({
        ...VALID_LISTING,
        mediaUrls: [],
      });
    } catch (error) {
      validationError = error;
    }

    expect(validationError).toBeInstanceOf(WixValidationError);
    if (validationError instanceof WixValidationError) {
      expect(validationError.errors.some((err) => err.field === "mediaUrls")).toBe(true);
    }
    expect(mock.getState().requestCount).toBe(0);
    expect(sleepCalls).toHaveLength(0);
  });

  it("recovers from transient 5xx responses on a real loopback HTTP server", async () => {
    let versionAttempts = 0;
    let productAttempts = 0;

    const server = createServer((req, res) => {
      void (async () => {
        for await (const _chunk of req) {
          // Drain request body before responding
        }

        const method = (req.method ?? "GET").toUpperCase();
        const pathname = new URL(req.url ?? "/", "http://127.0.0.1").pathname;

        const send = (status: number, body: unknown) => {
          const json = JSON.stringify(body);
          res.writeHead(status, {
            connection: "close",
            "content-type": "application/json; charset=utf-8",
            "content-length": String(Buffer.byteLength(json)),
          });
          res.end(json);
        };

        if (method === "GET" && pathname === "/stores/v1/catalog/version") {
          versionAttempts += 1;
          if (versionAttempts <= 2) {
            send(503, { code: "SERVICE_UNAVAILABLE", message: "Simulated 503 outage" });
            return;
          }
          send(200, { catalogVersion: "V3_CATALOG" });
          return;
        }

        if (method === "POST" && pathname === "/stores/v3/products/with-inventory") {
          productAttempts += 1;
          if (productAttempts === 1) {
            send(502, { code: "BAD_GATEWAY", message: "Simulated 502 gateway error" });
            return;
          }

          send(201, {
            product: {
              id: "wix-v3-prod-loopback-1",
              name: VALID_LISTING.title,
              handle: skuToWixHandle(VALID_LISTING.sku),
              sku: VALID_LISTING.sku,
              visible: true,
              updatedDate: new Date().toISOString(),
            },
            inventory: {
              id: "wix-v3-inv-loopback-1",
              productId: "wix-v3-prod-loopback-1",
              trackQuantity: true,
              quantity: 1,
              inStock: true,
            },
          });
          return;
        }

        send(404, { code: "NOT_FOUND", message: `Unexpected ${method} ${pathname}` });
      })();
    });

    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", () => {
        server.off("error", reject);
        resolve();
      });
    });

    try {
      const address = server.address() as AddressInfo;
      const loopbackUrl = `http://127.0.0.1:${address.port}`;
      const sleepCalls: number[] = [];

      const client = createWixClient({
        apiKey: EXPECTED_API_KEY,
        siteId: EXPECTED_SITE_ID,
        accountId: EXPECTED_ACCOUNT_ID,
        baseUrl: loopbackUrl,
        retry: {
          maxRetries: 3,
          baseDelayMs: 100,
          maxDelayMs: 2_000,
          jitterRatio: 0.25,
          random: () => 0.5,
          sleep: async (ms) => {
            sleepCalls.push(ms);
          },
        },
      });

      const mode = await client.detectCatalogVersion();
      expect(mode).toBe("V3");
      expect(versionAttempts).toBe(3);
      expect(sleepCalls).toEqual([100, 200]);

      const upsertResult = await client.upsertListing(VALID_LISTING);
      expect(productAttempts).toBe(2);
      expect(upsertResult.catalogVersion).toBe("V3");
      expect(upsertResult.created).toBe(true);
      expect(upsertResult.httpStatus).toBe(201);
      expect(upsertResult.retryCount).toBe(1);
      expect(upsertResult.wixProductId).toBe("wix-v3-prod-loopback-1");
      expect(upsertResult.handle).toBe(skuToWixHandle(VALID_LISTING.sku));
      expect(sleepCalls).toEqual([100, 200, 100]);
    } finally {
      await new Promise<void>((resolve, reject) => {
        server.close((err) => {
          if (err) {
            reject(err);
            return;
          }
          resolve();
        });
      });
    }
  });

  it("resolves authScheme and wireFormat helpers and validates env overrides", () => {
    expect(isLiveWixHost("https://www.wixapis.com")).toBe(true);
    expect(isLiveWixHost("https://sandbox.wixapis.com")).toBe(true);
    expect(isLiveWixHost("http://127.0.0.1:4123")).toBe(false);

    expect(resolveAuthScheme("auto", "https://www.wixapis.com")).toBe("api-key");
    expect(resolveAuthScheme(undefined, "http://127.0.0.1:4123")).toBe("bearer");
    expect(resolveAuthScheme("api-key", "http://127.0.0.1:4123")).toBe("api-key");

    expect(resolveWireFormat("auto", "https://www.wixapis.com")).toBe("wix-rest");
    expect(resolveWireFormat(undefined, "http://127.0.0.1:4123")).toBe("canonical");
    expect(resolveWireFormat("wix-rest", "http://127.0.0.1:4123")).toBe("wix-rest");

    expect(formatAuthorizationHeader("live-key", "api-key")).toBe("live-key");
    expect(formatAuthorizationHeader("Bearer live-key", "api-key")).toBe("Bearer live-key");
    expect(formatAuthorizationHeader("live-key", "bearer")).toBe("Bearer live-key");
    expect(formatAuthorizationHeader("Bearer live-key", "bearer")).toBe("Bearer live-key");

    expect(() =>
      createWixClientFromEnv({
        WIX_API_KEY: "live-key",
        WIX_SITE_ID: EXPECTED_SITE_ID,
        WIX_ACCOUNT_ID: EXPECTED_ACCOUNT_ID,
        WIX_AUTH_SCHEME: "invalid-scheme",
      }),
    ).toThrow(WixClientError);

    expect(() =>
      createWixClientFromEnv({
        WIX_API_KEY: "live-key",
        WIX_SITE_ID: EXPECTED_SITE_ID,
        WIX_ACCOUNT_ID: EXPECTED_ACCOUNT_ID,
        WIX_WIRE_FORMAT: "invalid-format",
      }),
    ).toThrow(WixClientError);
  });

  it("supports wix-rest wireFormat with api-key auth for live V3 detect, create, idempotent PATCH, and 429 retry", async () => {
    const recordedRequests: Array<{
      readonly method: string;
      readonly pathname: string;
      readonly authorization: string;
    }> = [];

    const spyFetch: typeof globalThis.fetch = async (input, init) => {
      const url = new URL(typeof input === "string" ? input : input.toString());
      const headers = new Headers(init?.headers);
      recordedRequests.push({
        method: (init?.method ?? "GET").toUpperCase(),
        pathname: url.pathname,
        authorization: headers.get("authorization") ?? "",
      });
      return globalThis.fetch(input, init);
    };

    const sleepCalls: number[] = [];
    const client = createWixClientFromEnv(
      {
        WIX_API_KEY: EXPECTED_API_KEY,
        WIX_SITE_ID: EXPECTED_SITE_ID,
        WIX_ACCOUNT_ID: EXPECTED_ACCOUNT_ID,
        WIX_API_BASE_URL: baseUrl,
        WIX_AUTH_SCHEME: "api-key",
        WIX_WIRE_FORMAT: "wix-rest",
      },
      {
        fetch: spyFetch,
        retry: {
          maxRetries: 3,
          baseDelayMs: 100,
          maxDelayMs: 2_000,
          jitterRatio: 0.25,
          respectRetryAfter: true,
          random: () => 0.5,
          sleep: async (ms) => {
            sleepCalls.push(ms);
          },
        },
      },
    );

    await expect(client.detectCatalogVersion()).resolves.toBe("V3");
    expect(recordedRequests[0]).toEqual({
      method: "GET",
      pathname: "/stores/v3/provision/version",
      authorization: EXPECTED_API_KEY,
    });

    const first = await client.upsertListing(VALID_LISTING);
    expect(first.catalogVersion).toBe("V3");
    expect(first.created).toBe(true);
    expect(first.httpStatus).toBe(201);
    expect(first.handle).toBe(skuToWixHandle(VALID_LISTING.sku));
    expect(first.inventory.quantity).toBe(1);
    expect(first.inventory.inStock).toBe(true);

    // Idempotent re-sync queries by slug then PATCHes by product ID
    mock.configure({ throttle429Count: 1, retryAfterSeconds: 1 });
    const updated = await client.upsertListing(
      {
        ...VALID_LISTING,
        title: "Live V3 Updated Mahogany Chair",
        price: 1525.75,
      },
      { quantity: 4 },
    );
    expect(updated.catalogVersion).toBe("V3");
    expect(updated.created).toBe(false);
    expect(updated.httpStatus).toBe(200);
    expect(updated.wixProductId).toBe(first.wixProductId);
    expect(updated.inventory.quantity).toBe(4);
    expect(updated.retryCount).toBe(1);
    expect(sleepCalls).toEqual([1000]);

    const state = mock.getState();
    expect(state.products).toHaveLength(1);
    expect(state.inventoryItems).toHaveLength(1);
    expect(state.products[0]?.name).toBe("Live V3 Updated Mahogany Chair");
    expect(state.products[0]?.price).toBe(1525.75);
    expect(state.inventoryItems[0]?.quantity).toBe(4);

    // Verify all requests used raw API key (no Bearer prefix) and live V3 REST paths
    expect(recordedRequests.every((r) => r.authorization === EXPECTED_API_KEY)).toBe(true);
    expect(recordedRequests.map((r) => `${r.method} ${r.pathname}`)).toEqual([
      "GET /stores/v3/provision/version",
      "POST /stores/v3/products/query",
      "POST /stores/v3/products-with-inventory",
      "POST /stores/v3/products/query",
      "POST /stores/v3/products/query",
      "PATCH /stores/v3/products/" + encodeURIComponent(first.wixProductId),
    ]);
  });

  it("supports wix-rest wireFormat with api-key auth for live V1 create, query, and /product/:id inventory", async () => {
    mock.configure({ mode: "V1" });

    const recordedRequests: Array<{
      readonly method: string;
      readonly pathname: string;
      readonly authorization: string;
    }> = [];

    const spyFetch: typeof globalThis.fetch = async (input, init) => {
      const url = new URL(typeof input === "string" ? input : input.toString());
      const headers = new Headers(init?.headers);
      recordedRequests.push({
        method: (init?.method ?? "GET").toUpperCase(),
        pathname: url.pathname,
        authorization: headers.get("authorization") ?? "",
      });
      return globalThis.fetch(input, init);
    };

    const client = createWixClient({
      apiKey: EXPECTED_API_KEY,
      siteId: EXPECTED_SITE_ID,
      accountId: EXPECTED_ACCOUNT_ID,
      baseUrl,
      authScheme: "api-key",
      wireFormat: "wix-rest",
      fetch: spyFetch,
    });

    const first = await client.upsertListing(VALID_LISTING);
    expect(first.catalogVersion).toBe("V1");
    expect(first.created).toBe(true);
    expect(first.httpStatus).toBe(201);
    expect(first.inventory.quantity).toBe(1);
    expect(first.inventory.inStock).toBe(true);

    const updated = await client.upsertListing(
      {
        ...VALID_LISTING,
        title: "Live V1 Updated Mahogany Chair",
        price: 880,
      },
      { quantity: 0 },
    );
    expect(updated.catalogVersion).toBe("V1");
    expect(updated.created).toBe(false);
    expect(updated.httpStatus).toBe(200);
    expect(updated.wixProductId).toBe(first.wixProductId);
    expect(updated.inventory.quantity).toBe(0);
    expect(updated.inventory.inStock).toBe(false);

    const state = mock.getState();
    expect(state.products).toHaveLength(1);
    expect(state.inventoryItems).toHaveLength(1);
    expect(state.products[0]?.name).toBe("Live V1 Updated Mahogany Chair");
    expect(state.inventoryItems[0]?.quantity).toBe(0);

    expect(recordedRequests.every((r) => r.authorization === EXPECTED_API_KEY)).toBe(true);
    expect(recordedRequests.map((r) => `${r.method} ${r.pathname}`)).toEqual([
      "GET /stores/v3/provision/version",
      "POST /stores/v1/products/query",
      "POST /stores/v1/products",
      `PATCH /stores/v2/inventoryItems/product/${encodeURIComponent(first.wixProductId)}`,
      "POST /stores/v1/products/query",
      `PATCH /stores/v1/products/${encodeURIComponent(first.wixProductId)}`,
      `PATCH /stores/v2/inventoryItems/product/${encodeURIComponent(first.wixProductId)}`,
    ]);
  });

  it("falls back to /stores/v1/catalog/version when /stores/v3/provision/version returns 404 in wix-rest mode", async () => {
    const paths: string[] = [];
    const customFetch: typeof globalThis.fetch = async (input, init) => {
      const url = new URL(typeof input === "string" ? input : input.toString());
      paths.push(url.pathname);
      if (url.pathname === "/stores/v3/provision/version") {
        return new Response(JSON.stringify({ code: "NOT_FOUND", message: "Not found" }), {
          status: 404,
          headers: { "content-type": "application/json" },
        });
      }
      return globalThis.fetch(input, init);
    };

    const client = createWixClient({
      apiKey: EXPECTED_API_KEY,
      siteId: EXPECTED_SITE_ID,
      accountId: EXPECTED_ACCOUNT_ID,
      baseUrl,
      authScheme: "api-key",
      wireFormat: "wix-rest",
      fetch: customFetch,
    });

    await expect(client.detectCatalogVersion()).resolves.toBe("V3");
    expect(paths).toEqual(["/stores/v3/provision/version", "/stores/v1/catalog/version"]);
  });
});
