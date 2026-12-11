import { eq, like } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  DuplicateSkuError,
  InvalidSyncStateTransitionError,
  ListingNotFoundError,
  SEED_LISTINGS,
  createDbClient,
  createListingRepository,
  listings,
  runMigrations,
  seedDatabase,
  type DbClientHandle,
  type ListingRepositoryContract,
} from "./index.js";

const TEST_SKU_PREFIX = "ITEST-DB-";

describe("PostgreSQL persistence integration (@salvage/db)", () => {
  let client: DbClientHandle | undefined;
  let repo: ListingRepositoryContract;

  beforeAll(async () => {
    // Verify migrations apply cleanly and idempotently
    await runMigrations();
    await runMigrations();

    client = createDbClient();
    repo = createListingRepository(client.db);
  });

  beforeEach(async () => {
    if (!client) {
      return;
    }
    await client.db.delete(listings).where(like(listings.sku, `${TEST_SKU_PREFIX}%`));
  });

  afterAll(async () => {
    if (!client) {
      return;
    }
    try {
      await client.db.delete(listings).where(like(listings.sku, `${TEST_SKU_PREFIX}%`));
    } finally {
      await client.close();
    }
  });

  it("supports full CRUD lifecycle and preserves canonical @salvage/types fields", async () => {
    const created = await repo.create({
      sku: `${TEST_SKU_PREFIX}CRUD-001`,
      title: "Georgian Walnut Tea Caddy",
      description: "Early 19th-century walnut tea caddy with brass escutcheon.",
      price: 275.5,
      currency: "USD",
      dimensions: { width: 9, height: 6.5, depth: 5, unit: "IN", weightKg: 1.3 },
      conditionGrade: "VERY_GOOD",
      periodEra: "Georgian (1714-1830)",
      mediaUrls: ["https://images.salvagehub.example/tea-caddy.jpg"],
      syncStatus: "DRAFT",
    });

    expect(created.id).toMatch(/^[0-9a-f-]{36}$/i);
    expect(created.price).toBe(275.5);
    expect(created.wixProductId).toBeNull();
    expect(created.lastSyncedAt).toBeNull();

    const bySku = await repo.findBySku(created.sku);
    expect(bySku).toEqual(created);

    const updated = await repo.update(created.id, {
      price: 299.95,
      title: "Georgian Walnut Tea Caddy (Restored)",
    });
    expect(updated.price).toBe(299.95);
    expect(updated.title).toBe("Georgian Walnut Tea Caddy (Restored)");
    expect(updated.currency).toBe("USD");
    expect(updated.mediaUrls).toEqual(["https://images.salvagehub.example/tea-caddy.jpg"]);

    const deleted = await repo.deleteById(created.id);
    expect(deleted).toBe(true);
    expect(await repo.findById(created.id)).toBeNull();
  });

  it("enforces unique SKU constraint at the database level", async () => {
    const sku = `${TEST_SKU_PREFIX}UNIQUE-001`;
    await repo.create({
      sku,
      title: "Cast Bronze Candelabra",
      description: "Pair of French bronze candelabra.",
      price: 410,
      currency: "USD",
      dimensions: { width: 12, height: 16, depth: 12, unit: "IN" },
      conditionGrade: "GOOD",
      periodEra: "Late 19th Century",
      mediaUrls: [],
      syncStatus: "DRAFT",
    });

    await expect(
      repo.create({
        sku,
        title: "Duplicate SKU Item",
        description: "Should fail unique SKU constraint.",
        price: 150,
        currency: "USD",
        dimensions: { width: 8, height: 8, depth: 8, unit: "IN" },
        conditionGrade: "FAIR",
        periodEra: "20th Century",
        mediaUrls: [],
        syncStatus: "DRAFT",
      }),
    ).rejects.toThrow(DuplicateSkuError);
  });

  it("enforces sync state transitions and records sync_events audit history with cascade delete", async () => {
    const listing = await repo.create({
      sku: `${TEST_SKU_PREFIX}SYNC-001`,
      title: "Arts & Crafts Oak Morris Chair",
      description: "Quarter-sawn white oak reclining chair with pegged mortise joinery.",
      price: 1250,
      currency: "USD",
      dimensions: { width: 31, height: 39, depth: 34, unit: "IN" },
      conditionGrade: "VERY_GOOD",
      periodEra: "Arts & Crafts (1880-1920)",
      mediaUrls: ["https://images.salvagehub.example/morris-chair.jpg"],
      syncStatus: "DRAFT",
    });

    // Invalid jump DRAFT -> SYNCED is rejected via both transitionSyncStatus and update
    await expect(repo.transitionSyncStatus(listing.id, "SYNCED")).rejects.toThrow(
      InvalidSyncStateTransitionError,
    );
    await expect(repo.update(listing.id, { syncStatus: "SYNCED" })).rejects.toThrow(
      InvalidSyncStateTransitionError,
    );

    const ready = await repo.transitionSyncStatus(listing.id, "READY");
    expect(ready.syncStatus).toBe("READY");

    const syncing = await repo.transitionSyncStatus(listing.id, "SYNCING");
    expect(syncing.syncStatus).toBe("SYNCING");

    const failedEvent = await repo.recordSyncEvent({
      listingId: listing.id,
      catalogVersion: "V3",
      status: "FAILED",
      httpStatus: 429,
      retryCount: 2,
      errorMessage: "Too Many Requests",
    });
    expect(failedEvent.httpStatus).toBe(429);

    const failed = await repo.transitionSyncStatus(listing.id, "FAILED");
    expect(failed.syncStatus).toBe("FAILED");

    await repo.transitionSyncStatus(listing.id, "SYNCING");
    const synced = await repo.updateSyncStatus(listing.id, "SYNCED", "wix-prod-morris-001");
    expect(synced.syncStatus).toBe("SYNCED");
    expect(synced.wixProductId).toBe("wix-prod-morris-001");
    expect(synced.lastSyncedAt).not.toBeNull();

    await repo.recordSyncEvent({
      listingId: listing.id,
      catalogVersion: "V3",
      status: "SUCCESS",
      httpStatus: 200,
      retryCount: 0,
      errorMessage: null,
    });

    const events = await repo.listSyncEvents(listing.id);
    expect(events).toHaveLength(2);
    expect(events[0]?.status).toBe("SUCCESS");
    expect(events[1]?.status).toBe("FAILED");

    // Non-existent listing raises ListingNotFoundError
    await expect(
      repo.transitionSyncStatus("99999999-9999-4999-8999-999999999999", "READY"),
    ).rejects.toThrow(ListingNotFoundError);

    // Deleting listing cascades to sync_events
    await repo.deleteById(listing.id);
    expect(await repo.listSyncEvents(listing.id)).toEqual([]);
  });

  it("runs seedDatabase idempotently across multiple sync states without duplicating rows", async () => {
    if (!client) {
      throw new Error("Database client was not initialized.");
    }

    const first = await seedDatabase(client.db);
    expect(first.listingsUpserted).toBe(SEED_LISTINGS.length);

    const second = await seedDatabase(client.db);
    expect(second.listingsUpserted).toBe(SEED_LISTINGS.length);
    expect(second.syncEventsInserted).toBe(0);

    for (const expected of SEED_LISTINGS) {
      const found = await client.db.select().from(listings).where(eq(listings.sku, expected.sku));
      expect(found).toHaveLength(1);
    }

    const syncedListings = await repo.list({ syncStatus: "SYNCED" });
    expect(syncedListings.length).toBeGreaterThanOrEqual(2);
  });

  it("enables Row-Level Security on listings and sync_events via migration 0001 while preserving owner CRUD", async () => {
    if (!client) {
      throw new Error("Database client was not initialized.");
    }

    const rlsResult = await client.pool.query<{ relname: string; relrowsecurity: boolean }>(
      `SELECT relname, relrowsecurity
       FROM pg_class
       WHERE relnamespace = 'public'::regnamespace
         AND relname IN ('listings', 'sync_events')
       ORDER BY relname`,
    );

    expect(rlsResult.rows).toEqual([
      { relname: "listings", relrowsecurity: true },
      { relname: "sync_events", relrowsecurity: true },
    ]);

    const created = await repo.create({
      sku: `${TEST_SKU_PREFIX}RLS-001`,
      title: "Victorian Brass Lantern",
      description: "Verifies table-owner CRUD remains functional with RLS enabled.",
      price: 185,
      currency: "USD",
      dimensions: { width: 10, height: 18, depth: 10, unit: "IN" },
      conditionGrade: "GOOD",
      periodEra: "Victorian (1837-1901)",
      mediaUrls: [],
      syncStatus: "DRAFT",
    });

    expect(await repo.findById(created.id)).toEqual(created);
    expect(await repo.deleteById(created.id)).toBe(true);
  });
});
