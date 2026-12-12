import { describe, expect, it } from "vitest";
import type { WixSyncReadyListing } from "@salvage/types";
import {
  mapCatalogVersionCodeToMode,
  mapListingToLiveWixV3Payload,
  mapListingToWixV1InventoryPayload,
  mapListingToWixV1ProductPayload,
  mapListingToWixV3Payload,
} from "./mappers.js";

const BASE_LISTING: WixSyncReadyListing = {
  id: "550e8400-e29b-41d4-a716-446655440000",
  sku: "ANT-1890_Chair.01",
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
  mediaUrls: [
    "https://cdn.example.com/items/chair-01-front.jpg",
    "https://cdn.example.com/items/chair-01-back.jpg",
  ],
  syncStatus: "READY",
  wixProductId: null,
  lastSyncedAt: null,
};

describe("wix payload mappers", () => {
  it("maps Wix catalog version codes to internal catalog modes", () => {
    expect(mapCatalogVersionCodeToMode("V3_CATALOG")).toBe("V3");
    expect(mapCatalogVersionCodeToMode("V1_CATALOG")).toBe("V1");
  });

  it("maps a sync-ready listing to a Wix V3 product + inventory payload", () => {
    const payload = mapListingToWixV3Payload(BASE_LISTING);

    expect(payload).toEqual({
      product: {
        name: "Victorian Mahogany Side Chair",
        handle: "ant-1890-chair-01",
        productType: "PHYSICAL",
        description: BASE_LISTING.description,
        sku: "ANT-1890_Chair.01",
        price: {
          amount: "1200.00",
          currency: "USD",
        },
        visible: true,
        media: {
          items: [
            {
              url: "https://cdn.example.com/items/chair-01-front.jpg",
              altText: "Victorian Mahogany Side Chair (1)",
            },
            {
              url: "https://cdn.example.com/items/chair-01-back.jpg",
              altText: "Victorian Mahogany Side Chair (2)",
            },
          ],
        },
      },
      inventory: {
        trackQuantity: true,
        quantity: 1,
        inStock: true,
      },
    });
  });

  it("formats fractional prices to 2 decimals and supports quantity 0 out-of-stock", () => {
    const payload = mapListingToWixV3Payload(
      { ...BASE_LISTING, price: 1250.5 },
      { quantity: 0, visible: false, trackQuantity: false },
    );

    expect(payload.product.price.amount).toBe("1250.50");
    expect(payload.product.visible).toBe(false);
    expect(payload.inventory).toEqual({
      trackQuantity: false,
      quantity: 0,
      inStock: false,
    });
  });

  it("keeps media item altText within 255 chars for maximum-length titles", () => {
    const longTitle = "A".repeat(160);
    const payload = mapListingToWixV3Payload({
      ...BASE_LISTING,
      title: longTitle,
    });

    const firstAltText = payload.product.media?.items[0]?.altText;
    const secondAltText = payload.product.media?.items[1]?.altText;

    expect(firstAltText).toBe(`${longTitle} (1)`);
    expect(secondAltText).toBe(`${longTitle} (2)`);
    expect(firstAltText?.length).toBeLessThanOrEqual(255);
    expect(secondAltText?.length).toBeLessThanOrEqual(255);
  });

  it("maps a sync-ready listing to a Wix V1 product payload", () => {
    const payload = mapListingToWixV1ProductPayload(
      { ...BASE_LISTING, price: 1250.5 },
      { visible: false },
    );

    expect(payload).toEqual({
      product: {
        name: "Victorian Mahogany Side Chair",
        productType: "physical",
        priceData: {
          price: 1250.5,
          currency: "USD",
        },
        description: BASE_LISTING.description,
        sku: "ANT-1890_Chair.01",
        visible: false,
        manageVariants: false,
        media: {
          items: [
            {
              url: "https://cdn.example.com/items/chair-01-front.jpg",
              altText: "Victorian Mahogany Side Chair (1)",
            },
            {
              url: "https://cdn.example.com/items/chair-01-back.jpg",
              altText: "Victorian Mahogany Side Chair (2)",
            },
          ],
        },
      },
    });
  });

  it("maps Wix V1 inventory payloads with defaults and zero-quantity overrides", () => {
    expect(mapListingToWixV1InventoryPayload()).toEqual({
      inventoryItem: {
        trackQuantity: true,
        quantity: 1,
        inStock: true,
      },
    });

    expect(mapListingToWixV1InventoryPayload({ quantity: 0, trackQuantity: false })).toEqual({
      inventoryItem: {
        trackQuantity: false,
        quantity: 0,
        inStock: false,
      },
    });
  });

  it("rejects negative or non-integer inventory quantities via Zod", () => {
    const expectZodError = (fn: () => unknown): void => {
      let caught: unknown;
      try {
        fn();
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeInstanceOf(Error);
      expect((caught as Error).name).toBe("ZodError");
    };

    expectZodError(() => mapListingToWixV3Payload(BASE_LISTING, { quantity: -1 }));
    expectZodError(() => mapListingToWixV3Payload(BASE_LISTING, { quantity: 1.5 }));
    expectZodError(() => mapListingToLiveWixV3Payload(BASE_LISTING, { quantity: -1 }));
    expectZodError(() => mapListingToLiveWixV3Payload(BASE_LISTING, { quantity: 1.5 }));
    expectZodError(() => mapListingToWixV1InventoryPayload({ quantity: -1 }));
    expectZodError(() => mapListingToWixV1InventoryPayload({ quantity: 2.25 }));
  });

  it("maps a sync-ready listing to a live Wix V3 REST product-with-inventory payload", () => {
    const payload = mapListingToLiveWixV3Payload(BASE_LISTING);

    expect(payload).toEqual({
      product: {
        name: "Victorian Mahogany Side Chair",
        productType: "PHYSICAL",
        physicalProperties: {},
        slug: "ant-1890-chair-01",
        plainDescription: BASE_LISTING.description,
        visible: true,
        variantsInfo: {
          variants: [
            {
              choices: [],
              sku: "ANT-1890_Chair.01",
              visible: true,
              physicalProperties: {},
              price: {
                actualPrice: {
                  amount: "1200.00",
                },
              },
              inventoryItem: {
                trackQuantity: true,
                quantity: 1,
                inStock: true,
              },
            },
          ],
        },
        media: {
          itemsInfo: {
            items: [
              {
                url: "https://cdn.example.com/items/chair-01-front.jpg",
                altText: "Victorian Mahogany Side Chair (1)",
                mediaType: "IMAGE",
              },
              {
                url: "https://cdn.example.com/items/chair-01-back.jpg",
                altText: "Victorian Mahogany Side Chair (2)",
                mediaType: "IMAGE",
              },
            ],
          },
        },
      },
    });
  });

  it("formats live Wix V3 fractional prices and zero-quantity options", () => {
    const payload = mapListingToLiveWixV3Payload(
      { ...BASE_LISTING, price: 1250.5 },
      { quantity: 0, visible: false, trackQuantity: false },
    );

    expect(payload.product.visible).toBe(false);
    expect(payload.product.variantsInfo.variants[0]?.price.actualPrice.amount).toBe("1250.50");
    expect(payload.product.variantsInfo.variants[0]?.inventoryItem).toEqual({
      trackQuantity: false,
      quantity: 0,
      inStock: false,
    });
  });
});
