import { describe, expect, it } from "vitest";
import {
  ConditionGradeSchema,
  CreateListingInputSchema,
  DimensionsSchema,
  ListingSchema,
  SkuSchema,
  SyncStatusSchema,
  UpdateListingInputSchema,
} from "./listing.js";

const VALID_LISTING = {
  id: "550e8400-e29b-41d4-a716-446655440000",
  sku: "ANT-1890-CHAIR-01",
  title: "Victorian Mahogany Side Chair",
  description: "Restored 19th-century mahogany side chair with original carved back.",
  price: 425.5,
  currency: "USD",
  dimensions: {
    width: 19.5,
    height: 36,
    depth: 18,
    unit: "IN" as const,
  },
  conditionGrade: "VERY_GOOD" as const,
  periodEra: "Victorian (1837-1901)",
  mediaUrls: ["https://cdn.example.com/items/chair-01-front.jpg"],
  syncStatus: "READY" as const,
  wixProductId: null,
  lastSyncedAt: null,
};

describe("canonical antique listing schemas", () => {
  it("parses a complete valid antique listing payload", () => {
    const parsed = ListingSchema.parse(VALID_LISTING);
    expect(parsed).toEqual(VALID_LISTING);
  });

  it("accepts all supported sync statuses and condition grades", () => {
    for (const status of ["DRAFT", "READY", "SYNCING", "SYNCED", "FAILED"]) {
      expect(SyncStatusSchema.parse(status)).toBe(status);
    }

    for (const grade of ["EXCELLENT", "VERY_GOOD", "GOOD", "FAIR", "RESTORATION_REQUIRED"]) {
      expect(ConditionGradeSchema.parse(grade)).toBe(grade);
    }
  });

  it("accepts synced listings with wixProductId and ISO-8601 lastSyncedAt", () => {
    const parsed = ListingSchema.parse({
      ...VALID_LISTING,
      syncStatus: "SYNCED",
      wixProductId: "wix-prod-12345",
      lastSyncedAt: "2026-12-09T12:30:00Z",
    });

    expect(parsed.wixProductId).toBe("wix-prod-12345");
    expect(parsed.lastSyncedAt).toBe("2026-12-09T12:30:00Z");
  });

  it("rejects missing required fields", () => {
    const result = ListingSchema.safeParse({
      id: VALID_LISTING.id,
      sku: VALID_LISTING.sku,
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      const missingPaths = result.error.issues.map((issue) => issue.path.join("."));
      expect(missingPaths).toContain("title");
      expect(missingPaths).toContain("price");
      expect(missingPaths).toContain("dimensions");
      expect(missingPaths).toContain("conditionGrade");
      expect(missingPaths).toContain("periodEra");
      expect(missingPaths).toContain("syncStatus");
    }
  });

  it("enforces boundary edge cases for sku, price, currency, dimensions, and mediaUrls", () => {
    expect(SkuSchema.safeParse("AB").success).toBe(false);
    expect(SkuSchema.safeParse("-BAD-SKU").success).toBe(false);
    expect(SkuSchema.safeParse("HAS SPACE").success).toBe(false);
    expect(SkuSchema.safeParse("A".repeat(65)).success).toBe(false);
    expect(SkuSchema.safeParse("SKU_01.A-B").success).toBe(true);

    expect(ListingSchema.safeParse({ ...VALID_LISTING, price: 0 }).success).toBe(false);
    expect(ListingSchema.safeParse({ ...VALID_LISTING, price: -10 }).success).toBe(false);
    expect(ListingSchema.safeParse({ ...VALID_LISTING, price: 1_000_000.01 }).success).toBe(false);
    expect(ListingSchema.safeParse({ ...VALID_LISTING, currency: "usd" }).success).toBe(false);
    expect(ListingSchema.safeParse({ ...VALID_LISTING, currency: "US" }).success).toBe(false);

    expect(
      DimensionsSchema.safeParse({ width: 0, height: 10, depth: 10, unit: "IN" }).success,
    ).toBe(false);
    expect(
      DimensionsSchema.safeParse({ width: 10, height: 10, depth: 10, unit: "CM", weightKg: 12.5 })
        .success,
    ).toBe(true);

    expect(
      ListingSchema.safeParse({
        ...VALID_LISTING,
        mediaUrls: ["javascript:alert(1)"],
      }).success,
    ).toBe(false);
    expect(
      ListingSchema.safeParse({
        ...VALID_LISTING,
        mediaUrls: Array.from({ length: 21 }, (_, i) => `https://cdn.example.com/${i}.jpg`),
      }).success,
    ).toBe(false);
    expect(
      ListingSchema.safeParse({
        ...VALID_LISTING,
        lastSyncedAt: "not-a-timestamp",
      }).success,
    ).toBe(false);
  });

  it("applies sensible defaults in CreateListingInputSchema and partial updates in UpdateListingInputSchema", () => {
    const created = CreateListingInputSchema.parse({
      sku: "ANT-1920-LAMP-02",
      title: "Art Deco Brass Table Lamp",
      description: "",
      price: 185,
      dimensions: { width: 10, height: 22, depth: 10 },
      conditionGrade: "GOOD",
      periodEra: "Art Deco (1920s)",
    });

    expect(created.currency).toBe("USD");
    expect(created.syncStatus).toBe("DRAFT");
    expect(created.mediaUrls).toEqual([]);
    expect(created.dimensions.unit).toBe("IN");

    const patch = UpdateListingInputSchema.parse({
      price: 199,
      syncStatus: "READY",
    });
    expect(patch).toEqual({ price: 199, syncStatus: "READY" });
  });
});
