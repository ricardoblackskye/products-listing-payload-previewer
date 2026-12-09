import { describe, expect, it } from "vitest";
import { ZodError } from "zod";
import { parseListing, safeParseListing, validateForWixSync } from "./validation.js";

const SYNC_READY_LISTING = {
  id: "550e8400-e29b-41d4-a716-446655440000",
  sku: "ANT-1890-CHAIR-01",
  title: "Victorian Mahogany Side Chair",
  description: "Restored 19th-century mahogany side chair with carved splat back.",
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

describe("listing validation helpers", () => {
  it("parseListing returns canonical listing for valid input and throws ZodError on invalid input", () => {
    const parsed = parseListing(SYNC_READY_LISTING);
    expect(parsed.sku).toBe("ANT-1890-CHAIR-01");

    expect(() => parseListing({ title: "" })).toThrow(ZodError);
  });

  it("safeParseListing returns structured field errors for invalid payloads", () => {
    const valid = safeParseListing(SYNC_READY_LISTING);
    expect(valid.valid).toBe(true);
    if (valid.valid) {
      expect(valid.errors).toEqual([]);
      expect(valid.data.id).toBe(SYNC_READY_LISTING.id);
    }

    const invalid = safeParseListing({
      ...SYNC_READY_LISTING,
      price: -5,
      dimensions: { ...SYNC_READY_LISTING.dimensions, width: 0 },
    });
    expect(invalid.valid).toBe(false);
    if (!invalid.valid) {
      const fields = invalid.errors.map((err) => err.field);
      expect(fields).toContain("price");
      expect(fields).toContain("dimensions.width");
    }
  });

  it("validateForWixSync accepts a publish-ready listing", () => {
    const result = validateForWixSync(SYNC_READY_LISTING);
    expect(result.valid).toBe(true);
    if (result.valid) {
      expect(result.data.mediaUrls.length).toBeGreaterThanOrEqual(1);
    }
  });

  it("validateForWixSync flags missing media, short description, and short title even when canonical DRAFT is valid", () => {
    const draftListing = {
      ...SYNC_READY_LISTING,
      title: "Hi",
      description: "Short",
      mediaUrls: [],
      syncStatus: "DRAFT" as const,
    };

    // Valid as a staged canonical draft
    expect(safeParseListing(draftListing).valid).toBe(true);

    // Rejected for Wix publishing with actionable field-level errors
    const syncCheck = validateForWixSync(draftListing);
    expect(syncCheck.valid).toBe(false);
    if (!syncCheck.valid) {
      const fields = syncCheck.errors.map((err) => err.field);
      expect(fields).toContain("title");
      expect(fields).toContain("description");
      expect(fields).toContain("mediaUrls");
      for (const err of syncCheck.errors) {
        expect(err.message.length).toBeGreaterThan(0);
        expect(err.code.length).toBeGreaterThan(0);
      }
    }
  });

  it("validateForWixSync returns root field error for non-object inputs", () => {
    const result = validateForWixSync(null);
    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.errors[0]?.field).toBe("root");
    }
  });
});
