import { ListingSchema, SyncEventSchema, type Listing, type SyncEvent } from "@salvage/types";
import type { SalvageDb } from "./client.js";
import { listings, syncEvents } from "./schema.js";

export const SEED_LISTINGS: readonly Listing[] = [
  ListingSchema.parse({
    id: "10000000-0000-4000-8000-000000000001",
    sku: "SLV-1890-CHAIR-001",
    title: "Victorian Carved Mahogany Hall Chair",
    description:
      "Late 19th-century English mahogany hall chair featuring a hand-carved shield back and turned front legs.",
    price: 485,
    currency: "USD",
    dimensions: { width: 19, height: 37.5, depth: 17.5, unit: "IN", weightKg: 9.2 },
    conditionGrade: "VERY_GOOD",
    periodEra: "Victorian (1837-1901)",
    mediaUrls: [
      "https://images.salvagehub.example/slv-1890-chair-001-front.jpg",
      "https://images.salvagehub.example/slv-1890-chair-001-detail.jpg",
    ],
    syncStatus: "SYNCED",
    wixProductId: "wix-seed-prod-001",
    lastSyncedAt: "2026-12-09T10:00:00.000Z",
  }),
  ListingSchema.parse({
    id: "10000000-0000-4000-8000-000000000002",
    sku: "SLV-1925-LAMP-002",
    title: "Art Deco Hammered Brass Desk Lamp",
    description:
      "1920s hammered brass desk lamp with articulated gooseneck arm and original green cased-glass shade.",
    price: 320,
    currency: "USD",
    dimensions: { width: 11, height: 18, depth: 8.5, unit: "IN", weightKg: 3.4 },
    conditionGrade: "EXCELLENT",
    periodEra: "Art Deco (1920s)",
    mediaUrls: ["https://images.salvagehub.example/slv-1925-lamp-002-front.jpg"],
    syncStatus: "SYNCED",
    wixProductId: "wix-seed-prod-002",
    lastSyncedAt: "2026-12-09T10:15:00.000Z",
  }),
  ListingSchema.parse({
    id: "10000000-0000-4000-8000-000000000003",
    sku: "SLV-1958-CREDENZA-003",
    title: "Mid-Century Danish Teak Sideboard",
    description:
      "Danish teak sideboard with sliding tambour doors, dovetailed interior trays, and tapered legs.",
    price: 1650,
    currency: "USD",
    dimensions: { width: 72, height: 31, depth: 18, unit: "IN", weightKg: 54 },
    conditionGrade: "GOOD",
    periodEra: "Mid-Century Modern (1950s)",
    mediaUrls: ["https://images.salvagehub.example/slv-1958-credenza-003-front.jpg"],
    syncStatus: "READY",
    wixProductId: null,
    lastSyncedAt: null,
  }),
  ListingSchema.parse({
    id: "10000000-0000-4000-8000-000000000004",
    sku: "SLV-1875-MIRROR-004",
    title: "Giltwood Overmantel Mirror",
    description: "",
    price: 790,
    currency: "USD",
    dimensions: { width: 48, height: 34, depth: 3.5, unit: "IN" },
    conditionGrade: "RESTORATION_REQUIRED",
    periodEra: "Late 19th Century",
    mediaUrls: [],
    syncStatus: "DRAFT",
    wixProductId: null,
    lastSyncedAt: null,
  }),
  ListingSchema.parse({
    id: "10000000-0000-4000-8000-000000000005",
    sku: "SLV-1910-MANTEL-005",
    title: "Edwardian Cast Iron Fireplace Surround",
    description:
      "Original Edwardian cast-iron surround with floral relief tiles and intact hood damper.",
    price: 940,
    currency: "USD",
    dimensions: { width: 54, height: 49, depth: 7, unit: "IN", weightKg: 68 },
    conditionGrade: "FAIR",
    periodEra: "Edwardian (1901-1910)",
    mediaUrls: ["https://images.salvagehub.example/slv-1910-mantel-005-front.jpg"],
    syncStatus: "FAILED",
    wixProductId: null,
    lastSyncedAt: null,
  }),
];

export const SEED_SYNC_EVENTS: readonly SyncEvent[] = [
  SyncEventSchema.parse({
    id: "20000000-0000-4000-8000-000000000001",
    listingId: "10000000-0000-4000-8000-000000000001",
    catalogVersion: "V3",
    status: "SUCCESS",
    httpStatus: 200,
    retryCount: 0,
    errorMessage: null,
    createdAt: "2026-12-09T10:00:00.000Z",
  }),
  SyncEventSchema.parse({
    id: "20000000-0000-4000-8000-000000000002",
    listingId: "10000000-0000-4000-8000-000000000002",
    catalogVersion: "V3",
    status: "SUCCESS",
    httpStatus: 200,
    retryCount: 1,
    errorMessage: null,
    createdAt: "2026-12-09T10:15:00.000Z",
  }),
  SyncEventSchema.parse({
    id: "20000000-0000-4000-8000-000000000003",
    listingId: "10000000-0000-4000-8000-000000000005",
    catalogVersion: "V3",
    status: "FAILED",
    httpStatus: 429,
    retryCount: 3,
    errorMessage: "Wix API rate limit exceeded after 3 retries",
    createdAt: "2026-12-09T10:30:00.000Z",
  }),
];

export interface SeedResult {
  readonly listingsUpserted: number;
  readonly syncEventsInserted: number;
}

export async function seedDatabase(db: SalvageDb): Promise<SeedResult> {
  for (const item of SEED_LISTINGS) {
    await db
      .insert(listings)
      .values({
        id: item.id,
        sku: item.sku,
        title: item.title,
        description: item.description,
        price: item.price.toFixed(2),
        currency: item.currency,
        dimensions: item.dimensions,
        conditionGrade: item.conditionGrade,
        periodEra: item.periodEra,
        mediaUrls: item.mediaUrls,
        syncStatus: item.syncStatus,
        wixProductId: item.wixProductId,
        lastSyncedAt: item.lastSyncedAt ? new Date(item.lastSyncedAt) : null,
      })
      .onConflictDoUpdate({
        target: listings.sku,
        set: {
          title: item.title,
          description: item.description,
          price: item.price.toFixed(2),
          currency: item.currency,
          dimensions: item.dimensions,
          conditionGrade: item.conditionGrade,
          periodEra: item.periodEra,
          mediaUrls: item.mediaUrls,
          syncStatus: item.syncStatus,
          wixProductId: item.wixProductId,
          lastSyncedAt: item.lastSyncedAt ? new Date(item.lastSyncedAt) : null,
          updatedAt: new Date(),
        },
      });
  }

  let syncEventsInserted = 0;
  for (const event of SEED_SYNC_EVENTS) {
    const inserted = await db
      .insert(syncEvents)
      .values({
        id: event.id,
        listingId: event.listingId,
        catalogVersion: event.catalogVersion,
        status: event.status,
        httpStatus: event.httpStatus,
        retryCount: event.retryCount,
        errorMessage: event.errorMessage,
        createdAt: new Date(event.createdAt),
      })
      .onConflictDoNothing({ target: syncEvents.id })
      .returning({ id: syncEvents.id });

    syncEventsInserted += inserted.length;
  }

  return {
    listingsUpserted: SEED_LISTINGS.length,
    syncEventsInserted,
  };
}
