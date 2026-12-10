import { describe, expect, it, vi } from "vitest";
import type { Listing } from "@salvage/types";
import {
  WIX_CLIENT_PACKAGE_INFO,
  WixClientError,
  WixValidationError,
  createWixClient,
  createWixClientFromEnv,
  preflightListingForWix,
} from "./index.js";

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

describe("@salvage/wix-client package entrypoint", () => {
  it("exports workspace package info", () => {
    expect(WIX_CLIENT_PACKAGE_INFO.name).toBe("@salvage/wix-client");
    expect(WIX_CLIENT_PACKAGE_INFO.ready).toBe(true);
  });

  it("preflights valid and invalid listings for Wix sync", () => {
    const validResult = preflightListingForWix(VALID_LISTING);
    expect(validResult.valid).toBe(true);

    const invalidResult = preflightListingForWix({
      ...VALID_LISTING,
      title: "Hi",
      mediaUrls: [],
    });
    expect(invalidResult.valid).toBe(false);
    if (!invalidResult.valid) {
      const fields = invalidResult.errors.map((err) => err.field);
      expect(fields).toContain("title");
      expect(fields).toContain("mediaUrls");
    }
  });

  it("validates required credentials, baseUrl, and timeoutMs in createWixClient", () => {
    expect(() =>
      createWixClient({
        apiKey: "   ",
        siteId: "site-1",
        accountId: "account-1",
      }),
    ).toThrow(WixClientError);

    expect(() =>
      createWixClient({
        apiKey: "key-1",
        siteId: "",
        accountId: "account-1",
      }),
    ).toThrow(WixClientError);

    expect(() =>
      createWixClient({
        apiKey: "key-1",
        siteId: "site-1",
        accountId: "",
      }),
    ).toThrow(WixClientError);

    expect(() =>
      createWixClient({
        apiKey: "key-1",
        siteId: "site-1",
        accountId: "account-1",
        baseUrl: "not-a-url",
      }),
    ).toThrow(WixClientError);

    expect(() =>
      createWixClient({
        apiKey: "key-1",
        siteId: "site-1",
        accountId: "account-1",
        baseUrl: "ftp://example.com",
      }),
    ).toThrow(WixClientError);

    expect(() =>
      createWixClient({
        apiKey: "key-1",
        siteId: "site-1",
        accountId: "account-1",
        timeoutMs: -1,
      }),
    ).toThrow(WixClientError);
  });

  it("creates a client from environment variables and supports overrides", async () => {
    expect(() => createWixClientFromEnv({})).toThrow(WixClientError);

    const fetchStub = vi.fn<typeof globalThis.fetch>(async (input, init) => {
      expect(String(input)).toBe("http://127.0.0.1:4010/stores/v1/catalog/version");
      expect(init?.method).toBe("GET");
      const headers = init?.headers as Record<string, string>;
      expect(headers.Authorization).toBe("Bearer env-api-key");
      expect(headers["wix-site-id"]).toBe("env-site-id");
      expect(headers["wix-account-id"]).toBe("override-account-id");

      return new Response(JSON.stringify({ catalogVersion: "V3_CATALOG" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });

    const client = createWixClientFromEnv(
      {
        WIX_API_KEY: "env-api-key",
        WIX_SITE_ID: "env-site-id",
        WIX_ACCOUNT_ID: "env-account-id",
        WIX_API_BASE_URL: "http://127.0.0.1:4010/",
      },
      {
        accountId: "override-account-id",
        fetch: fetchStub,
      },
    );

    await expect(client.detectCatalogVersion()).resolves.toBe("V3");
    await expect(client.detectCatalogVersion()).resolves.toBe("V3");
    expect(fetchStub).toHaveBeenCalledTimes(1);

    client.clearCatalogVersionCache();
    await expect(client.detectCatalogVersion()).resolves.toBe("V3");
    expect(fetchStub).toHaveBeenCalledTimes(2);
  });

  it("rejects invalid listings with WixValidationError before calling fetch", async () => {
    const fetchStub = vi.fn<typeof globalThis.fetch>();
    const client = createWixClient({
      apiKey: "Bearer pre-prefixed-key",
      siteId: "site-1",
      accountId: "account-1",
      fetch: fetchStub,
    });

    await expect(
      client.upsertListing({
        ...VALID_LISTING,
        mediaUrls: [],
      }),
    ).rejects.toThrow(WixValidationError);
    expect(fetchStub).not.toHaveBeenCalled();
  });
});
