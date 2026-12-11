import {
  createDbClient,
  createListingRepository,
  runMigrations,
  type DbClientHandle,
  type ListingRepositoryContract,
} from "@salvage/db";
import type { Listing, SyncEvent, ValidationResult, WixSyncReadyListing } from "@salvage/types";
import { createWixClient, type WixClient } from "@salvage/wix-client";
import { createWixMockServer, type WixMockServerHandle } from "@salvage/wix-mock";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  handleBatchSyncListings,
  handleCreateListing,
  handleDeleteListing,
  handleGetListing,
  handleListListings,
  handleSyncSingleListing,
  handleUpdateListing,
} from "./listing-handlers.js";
import type { DealerPortalServices } from "./runtime.js";
import type {
  BatchSyncOutcome,
  ListingWithSyncDetails,
  SyncListingOutcome,
} from "./sync-service.js";

const TEST_SKU_PREFIX = "DP-INT-";
const TEST_API_KEY = "dp-key";
const TEST_SITE_ID = "dp-site";
const TEST_ACCOUNT_ID = "dp-acct";

interface ListingMutationResponse {
  readonly listing: Listing;
  readonly readiness: ValidationResult<WixSyncReadyListing>;
}

interface ListingDetailResponse {
  readonly listing: Listing;
  readonly syncEvents: readonly SyncEvent[];
  readonly readiness: ValidationResult<WixSyncReadyListing>;
}

interface ValidationErrorResponse {
  readonly error: string;
  readonly errors: readonly { readonly path: string; readonly message: string }[];
}

interface ConflictErrorResponse {
  readonly error: string;
  readonly code: string;
}

function buildListingPayload(
  skuSuffix: string,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    sku: `${TEST_SKU_PREFIX}${skuSuffix}`,
    title: "Georgian Mahogany Bureau",
    description: "Early 19th-century mahogany slant-front bureau with brass pulls.",
    price: 1450,
    currency: "USD",
    dimensions: {
      width: 38,
      height: 42,
      depth: 20,
      unit: "IN",
      weightKg: 48,
    },
    conditionGrade: "VERY_GOOD",
    periodEra: "Georgian (1714-1830)",
    mediaUrls: ["https://cdn.example.com/items/bureau-01-front.jpg"],
    syncStatus: "READY",
    ...overrides,
  };
}

function jsonRequest(url: string, method: string, body?: unknown): Request {
  return new Request(url, {
    method,
    headers: { "content-type": "application/json" },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

async function cleanupTestListings(repository: ListingRepositoryContract): Promise<void> {
  const existing = await repository.list();
  for (const item of existing) {
    if (item.sku.startsWith(TEST_SKU_PREFIX)) {
      await repository.deleteById(item.id);
    }
  }
}

describe("Dealer Portal sync route handlers integration (PostgreSQL + @salvage/wix-mock)", () => {
  let dbClient: DbClientHandle | undefined;
  let repository: ListingRepositoryContract | undefined;
  let mockServer: WixMockServerHandle | undefined;
  let wixClient: WixClient;
  let services: DealerPortalServices;

  beforeAll(async () => {
    await runMigrations();

    dbClient = createDbClient();
    repository = createListingRepository(dbClient.db);

    mockServer = createWixMockServer({
      mode: "V3",
      expectedApiKey: TEST_API_KEY,
      expectedSiteId: TEST_SITE_ID,
      expectedAccountId: TEST_ACCOUNT_ID,
    });
    await mockServer.start(0, "127.0.0.1");
  });

  beforeEach(async () => {
    if (repository) {
      await cleanupTestListings(repository);
    }

    if (!repository || !mockServer) {
      throw new Error("Integration test dependencies were not initialized.");
    }

    mockServer.reset();
    mockServer.configure({
      mode: "V3",
      throttle429Count: 0,
      retryAfterSeconds: 1,
      expectedApiKey: TEST_API_KEY,
      expectedSiteId: TEST_SITE_ID,
      expectedAccountId: TEST_ACCOUNT_ID,
    });

    wixClient = createWixClient({
      apiKey: TEST_API_KEY,
      siteId: TEST_SITE_ID,
      accountId: TEST_ACCOUNT_ID,
      baseUrl: mockServer.getBaseUrl(),
      retry: {
        maxRetries: 1,
        baseDelayMs: 1,
        maxDelayMs: 5,
        sleep: async () => {},
      },
    });

    services = {
      repository,
      wixClient,
    };
  });

  afterAll(async () => {
    try {
      if (repository) {
        await cleanupTestListings(repository);
      }
    } finally {
      try {
        if (dbClient) {
          await dbClient.close();
        }
      } finally {
        if (mockServer) {
          await mockServer.stop();
        }
      }
    }
  });

  it("handles listing creation, listing retrieval, 400 validation errors, 409 duplicate SKUs, and deletion", async () => {
    const invalidResponse = await handleCreateListing(
      jsonRequest("http://localhost/api/listings", "POST", {
        sku: "X",
        title: "",
        price: -10,
      }),
      services,
    );
    expect(invalidResponse.status).toBe(400);
    const invalidBody = (await invalidResponse.json()) as ValidationErrorResponse;
    expect(Array.isArray(invalidBody.errors)).toBe(true);
    expect(invalidBody.errors.length).toBeGreaterThan(0);

    const payload = buildListingPayload("CRUD-001");
    const createResponse = await handleCreateListing(
      jsonRequest("http://localhost/api/listings", "POST", payload),
      services,
    );
    expect(createResponse.status).toBe(201);
    const createdBody = (await createResponse.json()) as ListingMutationResponse;
    expect(createdBody.listing.sku).toBe(`${TEST_SKU_PREFIX}CRUD-001`);
    expect(createdBody.listing.syncStatus).toBe("READY");
    expect(createdBody.listing.wixProductId).toBeNull();
    expect(createdBody.readiness.valid).toBe(true);

    const duplicateResponse = await handleCreateListing(
      jsonRequest("http://localhost/api/listings", "POST", payload),
      services,
    );
    expect(duplicateResponse.status).toBe(409);
    const duplicateBody = (await duplicateResponse.json()) as ConflictErrorResponse;
    expect(duplicateBody.code).toBe("DUPLICATE_SKU");

    const listResponse = await handleListListings(
      new Request("http://localhost/api/listings"),
      services,
    );
    expect(listResponse.status).toBe(200);
    const listBody = (await listResponse.json()) as {
      readonly listings: readonly ListingWithSyncDetails[];
    };
    const listedEntry = listBody.listings.find(
      (entry) => entry.listing.id === createdBody.listing.id,
    );
    expect(listedEntry).toBeDefined();
    expect(listedEntry?.latestSyncEvent).toBeNull();
    expect(listedEntry?.readiness.valid).toBe(true);

    const deleteResponse = await handleDeleteListing(createdBody.listing.id, services);
    expect(deleteResponse.status).toBe(200);
    expect(await deleteResponse.json()).toEqual({ deleted: true });

    const afterDeleteResponse = await handleGetListing(createdBody.listing.id, services);
    expect(afterDeleteResponse.status).toBe(404);
  });

  it("syncs a READY listing to V3 wix-mock, persists SYNCED state, and supports idempotent edit + re-sync", async () => {
    const createResponse = await handleCreateListing(
      jsonRequest("http://localhost/api/listings", "POST", buildListingPayload("SYNC-V3-001")),
      services,
    );
    expect(createResponse.status).toBe(201);
    const created = (await createResponse.json()) as ListingMutationResponse;
    const listingId = created.listing.id;

    const firstSyncResponse = await handleSyncSingleListing(listingId, services);
    expect(firstSyncResponse.status).toBe(200);
    const firstSync = (await firstSyncResponse.json()) as SyncListingOutcome;
    expect(firstSync.ok).toBe(true);
    expect(firstSync.listing.syncStatus).toBe("SYNCED");
    expect(typeof firstSync.wixProductId).toBe("string");
    expect(firstSync.wixProductId?.length).toBeGreaterThan(0);
    expect(firstSync.listing.wixProductId).toBe(firstSync.wixProductId);
    expect(firstSync.catalogVersion).toBe("V3");
    expect(firstSync.httpStatus).toBe(201);
    expect(firstSync.syncEvent?.status).toBe("SUCCESS");

    const getAfterFirstResponse = await handleGetListing(listingId, services);
    expect(getAfterFirstResponse.status).toBe(200);
    const getAfterFirst = (await getAfterFirstResponse.json()) as ListingDetailResponse;
    expect(getAfterFirst.listing.syncStatus).toBe("SYNCED");
    expect(getAfterFirst.listing.wixProductId).toBe(firstSync.wixProductId);
    expect(getAfterFirst.syncEvents).toHaveLength(1);
    expect(getAfterFirst.syncEvents[0]?.status).toBe("SUCCESS");

    const stateAfterFirst = mockServer!.getState();
    expect(stateAfterFirst.products).toHaveLength(1);
    expect(stateAfterFirst.inventoryItems).toHaveLength(1);
    expect(stateAfterFirst.products[0]?.id).toBe(firstSync.wixProductId);

    const updatedTitle = "Georgian Mahogany Bureau (French Polished)";
    const updatedPrice = 1695.5;
    const updateResponse = await handleUpdateListing(
      listingId,
      jsonRequest(`http://localhost/api/listings/${listingId}`, "PATCH", {
        title: updatedTitle,
        price: updatedPrice,
      }),
      services,
    );
    expect(updateResponse.status).toBe(200);
    const updatedBody = (await updateResponse.json()) as ListingMutationResponse;
    expect(updatedBody.listing.title).toBe(updatedTitle);
    expect(updatedBody.listing.price).toBe(updatedPrice);

    const secondSyncResponse = await handleSyncSingleListing(listingId, services);
    expect(secondSyncResponse.status).toBe(200);
    const secondSync = (await secondSyncResponse.json()) as SyncListingOutcome;
    expect(secondSync.ok).toBe(true);
    expect(secondSync.wixProductId).toBe(firstSync.wixProductId);
    expect(secondSync.httpStatus).toBe(200);
    expect(secondSync.catalogVersion).toBe("V3");
    expect(secondSync.syncEvent?.status).toBe("SUCCESS");

    const stateAfterSecond = mockServer!.getState();
    expect(stateAfterSecond.products).toHaveLength(1);
    expect(stateAfterSecond.inventoryItems).toHaveLength(1);
    expect(stateAfterSecond.products[0]?.name).toBe(updatedTitle);
    expect(stateAfterSecond.products[0]?.price).toBe(updatedPrice);

    const getAfterSecondResponse = await handleGetListing(listingId, services);
    expect(getAfterSecondResponse.status).toBe(200);
    const getAfterSecond = (await getAfterSecondResponse.json()) as ListingDetailResponse;
    expect(getAfterSecond.syncEvents).toHaveLength(2);
    expect(getAfterSecond.syncEvents.every((event) => event.status === "SUCCESS")).toBe(true);
  });

  it("persists 502 FAILED diagnostics on retry exhaustion and recovers cleanly on re-sync", async () => {
    const createResponse = await handleCreateListing(
      jsonRequest("http://localhost/api/listings", "POST", buildListingPayload("FAIL-001")),
      services,
    );
    expect(createResponse.status).toBe(201);
    const created = (await createResponse.json()) as ListingMutationResponse;
    const listingId = created.listing.id;

    mockServer!.configure({ throttle429Count: 5, retryAfterSeconds: 1 });

    const failedSyncResponse = await handleSyncSingleListing(listingId, services);
    expect(failedSyncResponse.status).toBe(502);
    const failedOutcome = (await failedSyncResponse.json()) as SyncListingOutcome;
    expect(failedOutcome.ok).toBe(false);
    expect(failedOutcome.listing.syncStatus).toBe("FAILED");
    expect(failedOutcome.httpStatus).toBe(429);
    expect(failedOutcome.retryCount).toBe(1);
    expect(failedOutcome.syncEvent?.status).toBe("FAILED");
    expect(typeof failedOutcome.errorMessage).toBe("string");
    expect((failedOutcome.errorMessage ?? "").length).toBeGreaterThan(0);

    const detailWhileFailedResponse = await handleGetListing(listingId, services);
    expect(detailWhileFailedResponse.status).toBe(200);
    const detailWhileFailed = (await detailWhileFailedResponse.json()) as ListingDetailResponse;
    expect(detailWhileFailed.listing.syncStatus).toBe("FAILED");
    expect(detailWhileFailed.syncEvents).toHaveLength(1);
    expect(detailWhileFailed.syncEvents[0]?.status).toBe("FAILED");
    expect(detailWhileFailed.syncEvents[0]?.httpStatus).toBe(429);
    expect(detailWhileFailed.syncEvents[0]?.retryCount).toBe(1);

    mockServer!.configure({ throttle429Count: 0 });

    const recoveryResponse = await handleSyncSingleListing(listingId, services);
    expect(recoveryResponse.status).toBe(200);
    const recoveryOutcome = (await recoveryResponse.json()) as SyncListingOutcome;
    expect(recoveryOutcome.ok).toBe(true);
    expect(recoveryOutcome.listing.syncStatus).toBe("SYNCED");
    expect(typeof recoveryOutcome.wixProductId).toBe("string");
    expect(recoveryOutcome.wixProductId?.length).toBeGreaterThan(0);
    expect(recoveryOutcome.syncEvent?.status).toBe("SUCCESS");

    const detailAfterRecoveryResponse = await handleGetListing(listingId, services);
    expect(detailAfterRecoveryResponse.status).toBe(200);
    const detailAfterRecovery = (await detailAfterRecoveryResponse.json()) as ListingDetailResponse;
    expect(detailAfterRecovery.listing.syncStatus).toBe("SYNCED");
    expect(detailAfterRecovery.syncEvents).toHaveLength(2);
    expect(detailAfterRecovery.syncEvents.map((event) => event.status)).toEqual([
      "SUCCESS",
      "FAILED",
    ]);

    expect(mockServer!.getState().products).toHaveLength(1);
  });

  it("returns 422 preflight validation errors without mutating DB status or calling wix-mock", async () => {
    const createResponse = await handleCreateListing(
      jsonRequest(
        "http://localhost/api/listings",
        "POST",
        buildListingPayload("DRAFT-001", {
          syncStatus: "DRAFT",
          mediaUrls: [],
        }),
      ),
      services,
    );
    expect(createResponse.status).toBe(201);
    const created = (await createResponse.json()) as ListingMutationResponse;
    expect(created.readiness.valid).toBe(false);
    const listingId = created.listing.id;

    const syncResponse = await handleSyncSingleListing(listingId, services);
    expect(syncResponse.status).toBe(422);
    const syncOutcome = (await syncResponse.json()) as SyncListingOutcome;
    expect(syncOutcome.ok).toBe(false);
    expect(syncOutcome.listing.syncStatus).toBe("DRAFT");
    expect(syncOutcome.syncEvent).toBeNull();
    expect(syncOutcome.validationErrors?.some((err) => err.field === "mediaUrls")).toBe(true);

    const detailResponse = await handleGetListing(listingId, services);
    expect(detailResponse.status).toBe(200);
    const detail = (await detailResponse.json()) as ListingDetailResponse;
    expect(detail.listing.syncStatus).toBe("DRAFT");
    expect(detail.syncEvents).toHaveLength(0);

    expect(mockServer!.getState().requestCount).toBe(0);
  });

  it("batch-syncs explicit listingIds and automatically picks up READY/FAILED listings when listingIds are omitted", async () => {
    const ready1Res = await handleCreateListing(
      jsonRequest("http://localhost/api/listings", "POST", buildListingPayload("BATCH-001")),
      services,
    );
    const ready2Res = await handleCreateListing(
      jsonRequest("http://localhost/api/listings", "POST", buildListingPayload("BATCH-002")),
      services,
    );
    const draftRes = await handleCreateListing(
      jsonRequest(
        "http://localhost/api/listings",
        "POST",
        buildListingPayload("BATCH-003", {
          syncStatus: "DRAFT",
          mediaUrls: [],
        }),
      ),
      services,
    );

    expect(ready1Res.status).toBe(201);
    expect(ready2Res.status).toBe(201);
    expect(draftRes.status).toBe(201);

    const ready1 = ((await ready1Res.json()) as ListingMutationResponse).listing;
    const ready2 = ((await ready2Res.json()) as ListingMutationResponse).listing;
    const draft = ((await draftRes.json()) as ListingMutationResponse).listing;

    const explicitBatchRes = await handleBatchSyncListings(
      jsonRequest("http://localhost/api/listings/sync", "POST", {
        listingIds: [ready1.id, ready2.id, draft.id],
      }),
      services,
    );
    expect(explicitBatchRes.status).toBe(200);
    const explicitBatch = (await explicitBatchRes.json()) as BatchSyncOutcome;
    expect(explicitBatch.total).toBe(3);
    expect(explicitBatch.succeeded).toBe(2);
    expect(explicitBatch.failed).toBe(1);

    expect(
      ((await (await handleGetListing(ready1.id, services)).json()) as ListingDetailResponse)
        .listing.syncStatus,
    ).toBe("SYNCED");
    expect(
      ((await (await handleGetListing(ready2.id, services)).json()) as ListingDetailResponse)
        .listing.syncStatus,
    ).toBe("SYNCED");
    expect(
      ((await (await handleGetListing(draft.id, services)).json()) as ListingDetailResponse).listing
        .syncStatus,
    ).toBe("DRAFT");
    expect(mockServer!.getState().products).toHaveLength(2);

    // Create one additional READY and one FAILED listing to verify omitted listingIds ({})
    const autoReadyRes = await handleCreateListing(
      jsonRequest("http://localhost/api/listings", "POST", buildListingPayload("BATCH-AUTO-READY")),
      services,
    );
    const autoFailedRes = await handleCreateListing(
      jsonRequest(
        "http://localhost/api/listings",
        "POST",
        buildListingPayload("BATCH-AUTO-FAILED", { syncStatus: "FAILED" }),
      ),
      services,
    );
    expect(autoReadyRes.status).toBe(201);
    expect(autoFailedRes.status).toBe(201);

    const autoReady = ((await autoReadyRes.json()) as ListingMutationResponse).listing;
    const autoFailed = ((await autoFailedRes.json()) as ListingMutationResponse).listing;

    const scopedServices: DealerPortalServices = {
      ...services,
      repository: {
        ...services.repository,
        list: async (filter?: Parameters<ListingRepositoryContract["list"]>[0]) =>
          (await services.repository.list(filter)).filter((item) =>
            item.sku.startsWith(TEST_SKU_PREFIX),
          ),
      },
    };

    mockServer!.reset();

    const autoBatchRes = await handleBatchSyncListings(
      jsonRequest("http://localhost/api/listings/sync", "POST", {}),
      scopedServices,
    );
    expect(autoBatchRes.status).toBe(200);
    const autoBatch = (await autoBatchRes.json()) as BatchSyncOutcome;

    expect(autoBatch.total).toBe(2);
    expect(autoBatch.succeeded).toBe(2);
    expect(autoBatch.failed).toBe(0);
    expect(autoBatch.results.find((r) => r.listing.id === autoReady.id)?.ok).toBe(true);
    expect(autoBatch.results.find((r) => r.listing.id === autoFailed.id)?.ok).toBe(true);
    expect(autoBatch.results.some((r) => r.listing.id === draft.id)).toBe(false);

    expect(
      ((await (await handleGetListing(autoReady.id, services)).json()) as ListingDetailResponse)
        .listing.syncStatus,
    ).toBe("SYNCED");
    expect(
      ((await (await handleGetListing(autoFailed.id, services)).json()) as ListingDetailResponse)
        .listing.syncStatus,
    ).toBe("SYNCED");
    expect(
      ((await (await handleGetListing(draft.id, services)).json()) as ListingDetailResponse).listing
        .syncStatus,
    ).toBe("DRAFT");

    expect(mockServer!.getState().products).toHaveLength(2);
    const productSkus = mockServer!.getState().products.map((product) => product.sku);
    expect(productSkus).toContain(autoReady.sku);
    expect(productSkus).toContain(autoFailed.sku);
  });
});
