import {
  createDbClient,
  createListingRepository,
  runMigrations,
  type DbClientHandle,
  type ListingRepositoryContract,
} from "@salvage/db";
import type { CreateListingInput, Listing } from "@salvage/types";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getPublishedListingBySku, listPublishedListings } from "./catalog.js";
import { handleGoogleMerchantFeed } from "./feed-handlers.js";
import type { GoogleMerchantJsonFeed } from "./google-merchant-feed.js";
import type { StorefrontServices } from "./runtime.js";

const TEST_SKU_PREFIX = "SF-INT-";

function buildCreateInput(
  skuSuffix: string,
  overrides: Partial<CreateListingInput> = {},
): CreateListingInput {
  return {
    sku: `${TEST_SKU_PREFIX}${skuSuffix}`,
    title: "Salvaged Architectural Fixture",
    description: "Authentic reclaimed architectural piece prepared for storefront catalog.",
    price: 875.5,
    currency: "USD",
    dimensions: {
      width: 32,
      height: 44,
      depth: 12,
      unit: "IN",
      weightKg: 28,
    },
    conditionGrade: "VERY_GOOD",
    periodEra: "Victorian (1837-1901)",
    mediaUrls: ["https://cdn.example.com/items/fixture-front.jpg"],
    syncStatus: "READY",
    ...overrides,
  };
}

async function cleanupTestListings(repository: ListingRepositoryContract): Promise<void> {
  const existing = await repository.list();
  for (const item of existing) {
    if (item.sku.startsWith(TEST_SKU_PREFIX)) {
      await repository.deleteById(item.id);
    }
  }
}

async function createSyncedListing(
  repository: ListingRepositoryContract,
  skuSuffix: string,
  wixProductId: string,
  overrides: Partial<CreateListingInput> = {},
): Promise<Listing> {
  const created = await repository.create(
    buildCreateInput(skuSuffix, { ...overrides, syncStatus: "READY" }),
  );
  await repository.transitionSyncStatus(created.id, "SYNCING");
  return repository.transitionSyncStatus(created.id, "SYNCED", { wixProductId });
}

function getExpectedOrigin(): string {
  return (process.env.STOREFRONT_BASE_URL?.trim() || "http://storefront.local").replace(/\/+$/, "");
}

describe("Storefront catalog & Google Merchant feed integration (PostgreSQL)", () => {
  let dbClient: DbClientHandle | undefined;
  let repository: ListingRepositoryContract | undefined;
  let scopedServices: StorefrontServices;

  beforeAll(async () => {
    await runMigrations();

    dbClient = createDbClient();
    repository = createListingRepository(dbClient.db);
  });

  beforeEach(async () => {
    if (!repository) {
      throw new Error("Integration test repository was not initialized.");
    }

    await cleanupTestListings(repository);

    const baseRepository = repository;
    scopedServices = {
      repository: {
        ...baseRepository,
        list: async (filter) =>
          (await baseRepository.list(filter)).filter((item) =>
            item.sku.startsWith(TEST_SKU_PREFIX),
          ),
      },
    };
  });

  afterAll(async () => {
    try {
      if (repository) {
        await cleanupTestListings(repository);
      }
    } finally {
      if (dbClient) {
        await dbClient.close();
      }
    }
  });

  it("queries only SYNCED listings in listPublishedListings and getPublishedListingBySku with query and conditionGrade filters", async () => {
    const syncedVictorian = await createSyncedListing(repository!, "CAT-001", "wix-sf-001", {
      title: "Victorian Leaded Stained Glass Transom",
      description: "Intact beveled glass panel in original oak sash.",
      periodEra: "Victorian (1837-1901)",
      conditionGrade: "EXCELLENT",
      price: 1125,
    });
    const syncedArtDeco = await createSyncedListing(repository!, "CAT-002", "wix-sf-002", {
      title: "Art Deco Bronze Elevator Grille",
      description: "Cast bronze geometric lobby grille with warm patina.",
      periodEra: "Art Deco (1920-1939)",
      conditionGrade: "GOOD",
      price: 2400.75,
    });
    const draftListing = await repository!.create(
      buildCreateInput("CAT-DRAFT", {
        title: "Draft Stained Glass Window",
        syncStatus: "DRAFT",
        mediaUrls: [],
      }),
    );
    const readyListing = await repository!.create(
      buildCreateInput("CAT-READY", {
        title: "Ready Bronze Sconce",
        syncStatus: "READY",
      }),
    );

    const allPublished = await listPublishedListings(scopedServices.repository);
    expect(allPublished.map((item) => item.sku).sort()).toEqual([
      syncedVictorian.sku,
      syncedArtDeco.sku,
    ]);
    expect(allPublished.some((item) => item.sku === draftListing.sku)).toBe(false);
    expect(allPublished.some((item) => item.sku === readyListing.sku)).toBe(false);

    const queryMatches = await listPublishedListings(scopedServices.repository, {
      query: "stained glass",
    });
    expect(queryMatches).toHaveLength(1);
    expect(queryMatches[0]?.id).toBe(syncedVictorian.id);

    const conditionMatches = await listPublishedListings(scopedServices.repository, {
      conditionGrade: "GOOD",
    });
    expect(conditionMatches).toHaveLength(1);
    expect(conditionMatches[0]?.id).toBe(syncedArtDeco.id);

    const fetchedSynced = await getPublishedListingBySku(
      scopedServices.repository,
      syncedVictorian.sku,
    );
    expect(fetchedSynced?.id).toBe(syncedVictorian.id);
    expect(fetchedSynced?.wixProductId).toBe("wix-sf-001");

    expect(await getPublishedListingBySku(scopedServices.repository, draftListing.sku)).toBeNull();
    expect(await getPublishedListingBySku(scopedServices.repository, readyListing.sku)).toBeNull();
    expect(
      await getPublishedListingBySku(scopedServices.repository, `${TEST_SKU_PREFIX}NON-EXISTENT`),
    ).toBeNull();
  });

  it("renders Google Merchant Center XML feed containing only SYNCED SF-INT-* listings", async () => {
    const synced1 = await createSyncedListing(repository!, "XML-001", "wix-xml-001", {
      title: "Edwardian Brass Chandelier",
      price: 1890.5,
      currency: "USD",
      periodEra: "Edwardian (1901-1910)",
      conditionGrade: "EXCELLENT",
      mediaUrls: [
        "https://cdn.example.com/items/chandelier-1.jpg",
        "https://cdn.example.com/items/chandelier-2.jpg",
        "https://cdn.example.com/items/chandelier-3.jpg",
      ],
    });
    const synced2 = await createSyncedListing(repository!, "XML-002", "wix-xml-002", {
      title: "Georgian Pine Mantelpiece",
      price: 1350,
      currency: "USD",
      periodEra: "Georgian (1714-1830)",
      conditionGrade: "VERY_GOOD",
      mediaUrls: [
        "https://cdn.example.com/items/mantel-1.jpg",
        "https://cdn.example.com/items/mantel-2.jpg",
      ],
    });
    const draft = await repository!.create(
      buildCreateInput("XML-DRAFT", {
        syncStatus: "DRAFT",
        mediaUrls: [],
      }),
    );
    const ready = await repository!.create(
      buildCreateInput("XML-READY", {
        syncStatus: "READY",
      }),
    );

    const response = await handleGoogleMerchantFeed(
      new Request("http://storefront.local/api/feed/google-merchant"),
      scopedServices,
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/xml; charset=utf-8");
    expect(response.headers.get("cache-control")).toBe("no-store");

    const xml = await response.text();
    const expectedOrigin = getExpectedOrigin();

    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
    expect(xml).toContain(`<g:id>${synced1.sku}</g:id>`);
    expect(xml).toContain(`<g:price>1890.50 USD</g:price>`);
    expect(xml).toContain(
      `<g:link>${expectedOrigin}/listings/${encodeURIComponent(synced1.sku)}</g:link>`,
    );
    expect(xml).toContain(
      "<g:additional_image_link>https://cdn.example.com/items/chandelier-2.jpg</g:additional_image_link>",
    );
    expect(xml).toContain(
      "<g:additional_image_link>https://cdn.example.com/items/chandelier-3.jpg</g:additional_image_link>",
    );

    expect(xml).toContain(`<g:id>${synced2.sku}</g:id>`);
    expect(xml).toContain(`<g:price>1350.00 USD</g:price>`);
    expect(xml).toContain(
      `<g:link>${expectedOrigin}/listings/${encodeURIComponent(synced2.sku)}</g:link>`,
    );
    expect(xml).toContain(
      "<g:additional_image_link>https://cdn.example.com/items/mantel-2.jpg</g:additional_image_link>",
    );

    expect(xml).not.toContain(draft.sku);
    expect(xml).not.toContain(ready.sku);
  });

  it("supports ?format=json, Accept: application/json negotiation, and returns 400 for unsupported formats", async () => {
    const synced1 = await createSyncedListing(repository!, "JSON-001", "wix-json-001", {
      title: "Victorian Slate Hearth",
      price: 750,
      currency: "USD",
      conditionGrade: "GOOD",
      periodEra: "Victorian (1837-1901)",
    });
    const synced2 = await createSyncedListing(repository!, "JSON-002", "wix-json-002", {
      title: "Mid-Century Teak Credenza Doors",
      price: 425.25,
      currency: "USD",
      conditionGrade: "EXCELLENT",
      periodEra: "Mid-Century (1945-1970)",
    });
    await repository!.create(
      buildCreateInput("JSON-DRAFT", {
        syncStatus: "DRAFT",
        mediaUrls: [],
      }),
    );

    const expectedOrigin = getExpectedOrigin();

    const jsonQueryRes = await handleGoogleMerchantFeed(
      new Request("http://storefront.local/api/feed/google-merchant?format=json"),
      scopedServices,
    );
    expect(jsonQueryRes.status).toBe(200);
    expect(jsonQueryRes.headers.get("content-type")).toContain("application/json");
    expect(jsonQueryRes.headers.get("cache-control")).toBe("no-store");

    const jsonFeed = (await jsonQueryRes.json()) as GoogleMerchantJsonFeed;
    expect(jsonFeed.channel.itemCount).toBe(2);
    expect(jsonFeed.channel.link).toBe(expectedOrigin);

    const byId = new Map(jsonFeed.items.map((item) => [item.id, item]));
    const item1 = byId.get(synced1.sku);
    const item2 = byId.get(synced2.sku);

    expect(item1).toMatchObject({
      id: synced1.sku,
      price: "750.00 USD",
      link: `${expectedOrigin}/listings/${encodeURIComponent(synced1.sku)}`,
      custom_label_0: "GOOD",
      custom_label_2: "wix-json-001",
    });
    expect(item2).toMatchObject({
      id: synced2.sku,
      price: "425.25 USD",
      link: `${expectedOrigin}/listings/${encodeURIComponent(synced2.sku)}`,
      custom_label_0: "EXCELLENT",
      custom_label_2: "wix-json-002",
    });

    const acceptJsonRes = await handleGoogleMerchantFeed(
      new Request("http://storefront.local/api/feed/google-merchant", {
        headers: { accept: "application/json" },
      }),
      scopedServices,
    );
    expect(acceptJsonRes.status).toBe(200);
    expect(acceptJsonRes.headers.get("content-type")).toContain("application/json");
    const acceptFeed = (await acceptJsonRes.json()) as GoogleMerchantJsonFeed;
    expect(acceptFeed.channel.itemCount).toBe(2);

    const invalidFormatRes = await handleGoogleMerchantFeed(
      new Request("http://storefront.local/api/feed/google-merchant?format=csv"),
      scopedServices,
    );
    expect(invalidFormatRes.status).toBe(400);
    expect(invalidFormatRes.headers.get("content-type")).toContain("application/json");
    expect(await invalidFormatRes.json()).toEqual({
      error: 'Unsupported feed format. Expected "xml" or "json".',
    });
  });
});
