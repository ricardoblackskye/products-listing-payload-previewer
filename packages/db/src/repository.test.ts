import { describe, expect, it } from "vitest";
import type { SalvageDb } from "./client.js";
import {
  DuplicateSkuError,
  InvalidSyncStateTransitionError,
  ListingNotFoundError,
  isPgUniqueViolation,
} from "./errors.js";
import { canTransitionSyncStatus, createListingRepository } from "./repository.js";
import type { ListingRow } from "./schema.js";

describe("sync state transition rules", () => {
  it("permits valid lifecycle transitions across DRAFT, READY, SYNCING, SYNCED, and FAILED", () => {
    expect(canTransitionSyncStatus("DRAFT", "READY")).toBe(true);
    expect(canTransitionSyncStatus("DRAFT", "SYNCING")).toBe(true);
    expect(canTransitionSyncStatus("READY", "DRAFT")).toBe(true);
    expect(canTransitionSyncStatus("READY", "SYNCING")).toBe(true);
    expect(canTransitionSyncStatus("SYNCING", "SYNCED")).toBe(true);
    expect(canTransitionSyncStatus("SYNCING", "FAILED")).toBe(true);
    expect(canTransitionSyncStatus("SYNCED", "READY")).toBe(true);
    expect(canTransitionSyncStatus("SYNCED", "SYNCING")).toBe(true);
    expect(canTransitionSyncStatus("FAILED", "DRAFT")).toBe(true);
    expect(canTransitionSyncStatus("FAILED", "READY")).toBe(true);
    expect(canTransitionSyncStatus("FAILED", "SYNCING")).toBe(true);
    expect(canTransitionSyncStatus("READY", "READY")).toBe(true);
  });

  it("blocks invalid direct jumps such as DRAFT -> SYNCED or READY -> SYNCED", () => {
    expect(canTransitionSyncStatus("DRAFT", "SYNCED")).toBe(false);
    expect(canTransitionSyncStatus("DRAFT", "FAILED")).toBe(false);
    expect(canTransitionSyncStatus("READY", "SYNCED")).toBe(false);
    expect(canTransitionSyncStatus("SYNCED", "DRAFT")).toBe(false);
    expect(canTransitionSyncStatus("SYNCED", "FAILED")).toBe(false);
  });
});

describe("database error helpers", () => {
  it("identifies direct and Drizzle-wrapped PostgreSQL 23505 unique constraint violations", () => {
    expect(isPgUniqueViolation({ code: "23505" })).toBe(true);
    expect(isPgUniqueViolation({ cause: { code: "23505" } })).toBe(true);
    expect(isPgUniqueViolation({ code: "23503" })).toBe(false);
    expect(isPgUniqueViolation(new Error("generic"))).toBe(false);
    expect(isPgUniqueViolation(null)).toBe(false);
  });

  it("formats typed domain error messages clearly", () => {
    expect(new DuplicateSkuError("ANT-001").message).toContain("ANT-001");
    expect(new ListingNotFoundError("id-123").message).toContain("id-123");
    expect(new InvalidSyncStateTransitionError("DRAFT", "SYNCED").message).toContain(
      "DRAFT -> SYNCED",
    );
  });

  it("handles circular and deep cause chains without overflowing the stack", () => {
    const circularA: { cause?: unknown } = {};
    const circularB: { cause?: unknown } = { cause: circularA };
    circularA.cause = circularB;
    expect(isPgUniqueViolation(circularA)).toBe(false);

    let deep: { code?: string; cause?: unknown } = { code: "23505" };
    for (let i = 0; i < 10; i += 1) {
      deep = { cause: deep };
    }
    expect(isPgUniqueViolation(deep)).toBe(false);
  });
});

function makeListingRow(overrides: Partial<ListingRow> = {}): ListingRow {
  const now = new Date("2026-01-01T00:00:00.000Z");
  return {
    id: "11111111-1111-4111-8111-111111111111",
    sku: "ANT-001",
    title: "Brass Lantern",
    description: "Reclaimed ship lantern",
    price: "250.00",
    currency: "USD",
    dimensions: { width: 10, height: 18, depth: 10, unit: "IN" },
    conditionGrade: "GOOD",
    periodEra: "1920s",
    mediaUrls: [],
    syncStatus: "DRAFT",
    wixProductId: null,
    lastSyncedAt: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function createMockDb(selectSequence: ListingRow[][], updateSequence: ListingRow[][]) {
  let selectIdx = 0;
  let updateIdx = 0;
  const capturedWhereArgs: unknown[] = [];

  const mockDb = {
    select: () => ({
      from: () => ({
        where: () => ({
          limit: async () => selectSequence[selectIdx++] ?? [],
        }),
      }),
    }),
    update: () => ({
      set: () => ({
        where: (predicate: unknown) => {
          capturedWhereArgs.push(predicate);
          return {
            returning: async () => updateSequence[updateIdx++] ?? [],
          };
        },
      }),
    }),
  };

  return {
    db: mockDb as unknown as SalvageDb,
    capturedWhereArgs,
  };
}

describe("repository sync status guards", () => {
  it("throws InvalidSyncStateTransitionError when transitionSyncStatus hits a concurrent status change", async () => {
    const initialRow = makeListingRow({ syncStatus: "DRAFT" });
    const concurrentRow = makeListingRow({ syncStatus: "SYNCED" });
    const { db } = createMockDb([[initialRow], [concurrentRow]], [[]]);
    const repo = createListingRepository(db);

    await expect(repo.transitionSyncStatus(initialRow.id, "READY")).rejects.toMatchObject({
      name: "InvalidSyncStateTransitionError",
      from: "SYNCED",
      to: "READY",
    });
  });

  it("throws ListingNotFoundError when transitionSyncStatus finds the row deleted on re-read", async () => {
    const initialRow = makeListingRow({ syncStatus: "DRAFT" });
    const { db } = createMockDb([[initialRow], []], [[]]);
    const repo = createListingRepository(db);

    await expect(repo.transitionSyncStatus(initialRow.id, "READY")).rejects.toBeInstanceOf(
      ListingNotFoundError,
    );
  });

  it("prevents update() from bypassing sync status transition rules", async () => {
    const initialRow = makeListingRow({ syncStatus: "DRAFT" });
    const { db, capturedWhereArgs } = createMockDb([[initialRow]], [[]]);
    const repo = createListingRepository(db);

    await expect(repo.update(initialRow.id, { syncStatus: "SYNCED" })).rejects.toMatchObject({
      name: "InvalidSyncStateTransitionError",
      from: "DRAFT",
      to: "SYNCED",
    });
    expect(capturedWhereArgs).toHaveLength(0);
  });

  it("enforces optimistic concurrency in update() when syncStatus is patched", async () => {
    const initialRow = makeListingRow({ syncStatus: "DRAFT" });
    const concurrentRow = makeListingRow({ syncStatus: "SYNCING" });
    const { db } = createMockDb([[initialRow], [concurrentRow]], [[]]);
    const repo = createListingRepository(db);

    await expect(repo.update(initialRow.id, { syncStatus: "READY" })).rejects.toMatchObject({
      name: "InvalidSyncStateTransitionError",
      from: "SYNCING",
      to: "READY",
    });
  });
});
