import { describe, expect, it } from "vitest";
import {
  DuplicateSkuError,
  InvalidSyncStateTransitionError,
  ListingNotFoundError,
  isPgUniqueViolation,
} from "./errors.js";
import { canTransitionSyncStatus } from "./repository.js";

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
});
