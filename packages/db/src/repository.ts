import {
  CreateListingInputSchema,
  ListingSchema,
  SyncEventSchema,
  UpdateListingInputSchema,
  type CreateListingInput,
  type Listing,
  type SyncEvent,
  type SyncStatus,
  type UpdateListingInput,
} from "@salvage/types";
import { and, asc, desc, eq } from "drizzle-orm";
import type { SalvageDb } from "./client.js";
import {
  DuplicateSkuError,
  InvalidSyncStateTransitionError,
  ListingNotFoundError,
  isPgUniqueViolation,
} from "./errors.js";
import { listings, syncEvents, type ListingRow, type SyncEventRow } from "./schema.js";

export const ALLOWED_SYNC_TRANSITIONS: Readonly<Record<SyncStatus, readonly SyncStatus[]>> = {
  DRAFT: ["DRAFT", "READY", "SYNCING"],
  READY: ["READY", "DRAFT", "SYNCING"],
  SYNCING: ["SYNCING", "SYNCED", "FAILED"],
  SYNCED: ["SYNCED", "READY", "SYNCING"],
  FAILED: ["FAILED", "DRAFT", "READY", "SYNCING"],
};

export function canTransitionSyncStatus(from: SyncStatus, to: SyncStatus): boolean {
  return ALLOWED_SYNC_TRANSITIONS[from].includes(to);
}

export function mapListingRow(row: ListingRow): Listing {
  return ListingSchema.parse({
    id: row.id,
    sku: row.sku,
    title: row.title,
    description: row.description,
    price: Number(row.price),
    currency: row.currency.trim(),
    dimensions: row.dimensions,
    conditionGrade: row.conditionGrade,
    periodEra: row.periodEra,
    mediaUrls: row.mediaUrls,
    syncStatus: row.syncStatus,
    wixProductId: row.wixProductId ?? null,
    lastSyncedAt: row.lastSyncedAt ? row.lastSyncedAt.toISOString() : null,
  });
}

export function mapSyncEventRow(row: SyncEventRow): SyncEvent {
  return SyncEventSchema.parse({
    id: row.id,
    listingId: row.listingId,
    catalogVersion: row.catalogVersion,
    status: row.status,
    httpStatus: row.httpStatus ?? null,
    retryCount: row.retryCount,
    errorMessage: row.errorMessage ?? null,
    createdAt: row.createdAt.toISOString(),
  });
}

export interface ListListingsFilter {
  readonly syncStatus?: SyncStatus;
}

export interface TransitionSyncStatusOptions {
  readonly wixProductId?: Listing["wixProductId"];
  readonly lastSyncedAt?: Listing["lastSyncedAt"];
}

export interface ListingRepositoryContract {
  list(filter?: ListListingsFilter): Promise<Listing[]>;
  findById(id: Listing["id"]): Promise<Listing | null>;
  findBySku(sku: Listing["sku"]): Promise<Listing | null>;
  create(input: CreateListingInput): Promise<Listing>;
  update(id: Listing["id"], patch: UpdateListingInput): Promise<Listing>;
  deleteById(id: Listing["id"]): Promise<boolean>;
  transitionSyncStatus(
    id: Listing["id"],
    nextStatus: SyncStatus,
    options?: TransitionSyncStatusOptions,
  ): Promise<Listing>;
  updateSyncStatus(
    id: Listing["id"],
    status: SyncStatus,
    wixProductId?: Listing["wixProductId"],
  ): Promise<Listing>;
  recordSyncEvent(event: Omit<SyncEvent, "id" | "createdAt">): Promise<SyncEvent>;
  listSyncEvents(listingId: Listing["id"]): Promise<SyncEvent[]>;
}

export type ListingRepository = ListingRepositoryContract;

export function createListingRepository(db: SalvageDb): ListingRepositoryContract {
  const findById = async (id: Listing["id"]): Promise<Listing | null> => {
    const rows = await db.select().from(listings).where(eq(listings.id, id)).limit(1);
    const row = rows[0];
    return row ? mapListingRow(row) : null;
  };

  const assertSyncTransition = async (
    id: Listing["id"],
    nextStatus: SyncStatus,
  ): Promise<Listing> => {
    const existing = await findById(id);
    if (!existing) {
      throw new ListingNotFoundError(id);
    }

    if (!canTransitionSyncStatus(existing.syncStatus, nextStatus)) {
      throw new InvalidSyncStateTransitionError(existing.syncStatus, nextStatus);
    }

    return existing;
  };

  const throwOptimisticSyncConflict = async (
    id: Listing["id"],
    nextStatus: SyncStatus,
  ): Promise<never> => {
    const latest = await findById(id);
    if (!latest) {
      throw new ListingNotFoundError(id);
    }
    throw new InvalidSyncStateTransitionError(latest.syncStatus, nextStatus);
  };

  const transitionSyncStatus = async (
    id: Listing["id"],
    nextStatus: SyncStatus,
    options: TransitionSyncStatusOptions = {},
  ): Promise<Listing> => {
    const existing = await assertSyncTransition(id, nextStatus);

    const nextWixProductId =
      options.wixProductId !== undefined ? options.wixProductId : existing.wixProductId;
    const nextLastSyncedAt =
      options.lastSyncedAt !== undefined
        ? options.lastSyncedAt
          ? new Date(options.lastSyncedAt)
          : null
        : nextStatus === "SYNCED"
          ? new Date()
          : existing.lastSyncedAt
            ? new Date(existing.lastSyncedAt)
            : null;

    const rows = await db
      .update(listings)
      .set({
        syncStatus: nextStatus,
        wixProductId: nextWixProductId,
        lastSyncedAt: nextLastSyncedAt,
        updatedAt: new Date(),
      })
      .where(and(eq(listings.id, id), eq(listings.syncStatus, existing.syncStatus)))
      .returning();

    const updated = rows[0];
    if (!updated) {
      return throwOptimisticSyncConflict(id, nextStatus);
    }
    return mapListingRow(updated);
  };

  return {
    async list(filter?: ListListingsFilter): Promise<Listing[]> {
      const baseQuery = db.select().from(listings);
      const rows = filter?.syncStatus
        ? await baseQuery
            .where(eq(listings.syncStatus, filter.syncStatus))
            .orderBy(desc(listings.createdAt), asc(listings.sku))
        : await baseQuery.orderBy(desc(listings.createdAt), asc(listings.sku));

      return rows.map(mapListingRow);
    },

    findById,

    async findBySku(sku: Listing["sku"]): Promise<Listing | null> {
      const rows = await db.select().from(listings).where(eq(listings.sku, sku)).limit(1);
      const row = rows[0];
      return row ? mapListingRow(row) : null;
    },

    async create(input: CreateListingInput): Promise<Listing> {
      const parsed = CreateListingInputSchema.parse(input);
      try {
        const rows = await db
          .insert(listings)
          .values({
            sku: parsed.sku,
            title: parsed.title,
            description: parsed.description,
            price: parsed.price.toFixed(2),
            currency: parsed.currency,
            dimensions: parsed.dimensions,
            conditionGrade: parsed.conditionGrade,
            periodEra: parsed.periodEra,
            mediaUrls: parsed.mediaUrls,
            syncStatus: parsed.syncStatus,
          })
          .returning();

        const created = rows[0];
        if (!created) {
          throw new Error("Failed to insert listing row.");
        }
        return mapListingRow(created);
      } catch (error) {
        if (isPgUniqueViolation(error)) {
          throw new DuplicateSkuError(parsed.sku);
        }
        throw error;
      }
    },

    async update(id: Listing["id"], patch: UpdateListingInput): Promise<Listing> {
      const parsed = UpdateListingInputSchema.parse(patch);
      const expectedSyncStatus =
        parsed.syncStatus !== undefined
          ? (await assertSyncTransition(id, parsed.syncStatus)).syncStatus
          : undefined;

      const updateValues: Partial<typeof listings.$inferInsert> = {
        updatedAt: new Date(),
      };

      if (parsed.sku !== undefined) updateValues.sku = parsed.sku;
      if (parsed.title !== undefined) updateValues.title = parsed.title;
      if (parsed.description !== undefined) updateValues.description = parsed.description;
      if (parsed.price !== undefined) updateValues.price = parsed.price.toFixed(2);
      if (parsed.currency !== undefined) updateValues.currency = parsed.currency;
      if (parsed.dimensions !== undefined) updateValues.dimensions = parsed.dimensions;
      if (parsed.conditionGrade !== undefined) updateValues.conditionGrade = parsed.conditionGrade;
      if (parsed.periodEra !== undefined) updateValues.periodEra = parsed.periodEra;
      if (parsed.mediaUrls !== undefined) updateValues.mediaUrls = parsed.mediaUrls;
      if (parsed.syncStatus !== undefined) updateValues.syncStatus = parsed.syncStatus;

      const predicate =
        expectedSyncStatus !== undefined
          ? and(eq(listings.id, id), eq(listings.syncStatus, expectedSyncStatus))
          : eq(listings.id, id);

      try {
        const rows = await db.update(listings).set(updateValues).where(predicate).returning();

        const updated = rows[0];
        if (!updated) {
          if (parsed.syncStatus !== undefined) {
            return throwOptimisticSyncConflict(id, parsed.syncStatus);
          }
          throw new ListingNotFoundError(id);
        }
        return mapListingRow(updated);
      } catch (error) {
        if (isPgUniqueViolation(error) && parsed.sku) {
          throw new DuplicateSkuError(parsed.sku);
        }
        throw error;
      }
    },

    async deleteById(id: Listing["id"]): Promise<boolean> {
      const rows = await db.delete(listings).where(eq(listings.id, id)).returning({
        id: listings.id,
      });
      return rows.length > 0;
    },

    transitionSyncStatus,

    async updateSyncStatus(
      id: Listing["id"],
      status: SyncStatus,
      wixProductId?: Listing["wixProductId"],
    ): Promise<Listing> {
      return transitionSyncStatus(id, status, {
        ...(wixProductId !== undefined ? { wixProductId } : {}),
      });
    },

    async recordSyncEvent(event: Omit<SyncEvent, "id" | "createdAt">): Promise<SyncEvent> {
      const rows = await db
        .insert(syncEvents)
        .values({
          listingId: event.listingId,
          catalogVersion: event.catalogVersion,
          status: event.status,
          httpStatus: event.httpStatus,
          retryCount: event.retryCount,
          errorMessage: event.errorMessage,
        })
        .returning();

      const created = rows[0];
      if (!created) {
        throw new Error("Failed to insert sync event row.");
      }
      return mapSyncEventRow(created);
    },

    async listSyncEvents(listingId: Listing["id"]): Promise<SyncEvent[]> {
      const rows = await db
        .select()
        .from(syncEvents)
        .where(eq(syncEvents.listingId, listingId))
        .orderBy(desc(syncEvents.createdAt));

      return rows.map(mapSyncEventRow);
    },
  };
}
