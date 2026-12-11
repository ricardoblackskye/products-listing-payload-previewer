import type { Listing } from "@salvage/types";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_FEED_DESCRIPTION,
  DEFAULT_FEED_TITLE,
  buildGoogleMerchantFeedItems,
  escapeXml,
  renderGoogleMerchantJson,
  renderGoogleMerchantXml,
} from "./google-merchant-feed.js";

function makeListing(overrides: Partial<Listing> = {}): Listing {
  return {
    id: "00000000-0000-4000-8000-000000000001",
    sku: "SLV-1001",
    title: "Victorian Cast-Iron Fireplace Surround",
    description: "Original 1890s cast-iron mantel with floral relief.",
    price: 1250.5,
    currency: "USD",
    dimensions: {
      width: 54,
      height: 48,
      depth: 10,
      unit: "IN",
      weightKg: 62,
    },
    conditionGrade: "VERY_GOOD",
    periodEra: "Victorian (1837-1901)",
    mediaUrls: [
      "https://cdn.example.com/items/mantel-front.jpg",
      "https://cdn.example.com/items/mantel-detail.jpg",
      "https://cdn.example.com/items/mantel-side.jpg",
    ],
    syncStatus: "SYNCED",
    wixProductId: "wix-prod-1001",
    lastSyncedAt: "2026-01-15T12:00:00.000Z",
    ...overrides,
  };
}

describe("google-merchant-feed", () => {
  describe("buildGoogleMerchantFeedItems", () => {
    it("includes only SYNCED listings and ignores DRAFT, READY, SYNCING, and FAILED listings", () => {
      const listings: Listing[] = [
        makeListing({
          id: "00000000-0000-4000-8000-000000000001",
          sku: "SLV-SYNCED-1",
          syncStatus: "SYNCED",
        }),
        makeListing({
          id: "00000000-0000-4000-8000-000000000002",
          sku: "SLV-DRAFT",
          syncStatus: "DRAFT",
          wixProductId: null,
          lastSyncedAt: null,
        }),
        makeListing({
          id: "00000000-0000-4000-8000-000000000003",
          sku: "SLV-READY",
          syncStatus: "READY",
          wixProductId: null,
          lastSyncedAt: null,
        }),
        makeListing({
          id: "00000000-0000-4000-8000-000000000004",
          sku: "SLV-SYNCING",
          syncStatus: "SYNCING",
          wixProductId: null,
          lastSyncedAt: null,
        }),
        makeListing({
          id: "00000000-0000-4000-8000-000000000005",
          sku: "SLV-FAILED",
          syncStatus: "FAILED",
          wixProductId: null,
          lastSyncedAt: null,
        }),
        makeListing({
          id: "00000000-0000-4000-8000-000000000006",
          sku: "SLV-SYNCED-2",
          syncStatus: "SYNCED",
          wixProductId: "wix-prod-1006",
        }),
      ];

      const items = buildGoogleMerchantFeedItems(listings, "https://storefront.example.com");

      expect(items).toHaveLength(2);
      expect(items.map((item) => item.id)).toEqual(["SLV-SYNCED-1", "SLV-SYNCED-2"]);
    });

    it("strips trailing slashes from origin, URL-encodes SKUs, formats 2-decimal prices, and maps media and labels", () => {
      const listing = makeListing({
        sku: "SLV 100/A&B",
        price: 1250.5,
        currency: "USD",
        conditionGrade: "EXCELLENT",
        periodEra: "Art Deco (1920-1939)",
        wixProductId: "wix-prod-art-deco",
        mediaUrls: [
          "https://cdn.example.com/items/primary.jpg",
          "https://cdn.example.com/items/extra-1.jpg",
          "https://cdn.example.com/items/extra-2.jpg",
        ],
      });

      const [item] = buildGoogleMerchantFeedItems([listing], "  https://shop.salvagehub.test///  ");

      expect(item).toEqual({
        id: "SLV 100/A&B",
        title: listing.title,
        description: listing.description,
        link: "https://shop.salvagehub.test/listings/SLV%20100%2FA%26B",
        image_link: "https://cdn.example.com/items/primary.jpg",
        additional_image_link: [
          "https://cdn.example.com/items/extra-1.jpg",
          "https://cdn.example.com/items/extra-2.jpg",
        ],
        availability: "in_stock",
        price: "1250.50 USD",
        condition: "used",
        brand: "Salvage Hub",
        mpn: "SLV 100/A&B",
        product_type: "Architectural Salvage > Art Deco (1920-1939)",
        custom_label_0: "EXCELLENT",
        custom_label_1: "Art Deco (1920-1939)",
        custom_label_2: "wix-prod-art-deco",
      });
    });

    it("handles integer prices and empty mediaUrls or null wixProductId cleanly", () => {
      const listing = makeListing({
        sku: "SLV-NO-MEDIA",
        price: 400,
        currency: "GBP",
        mediaUrls: [],
        wixProductId: null,
      });

      const [item] = buildGoogleMerchantFeedItems([listing], "https://shop.salvagehub.test/");

      expect(item?.price).toBe("400.00 GBP");
      expect(item?.image_link).toBe("");
      expect(item?.additional_image_link).toEqual([]);
      expect(item?.custom_label_2).toBe("");
    });
  });

  describe("escapeXml and renderGoogleMerchantXml", () => {
    it("escapes &, <, >, \", and ' characters", () => {
      expect(escapeXml(`Oak & Brass <"1890"> 'Original'`)).toBe(
        "Oak &amp; Brass &lt;&quot;1890&quot;&gt; &apos;Original&apos;",
      );
    });

    it("renders valid RSS 2.0 XML with escaped fields, multiple additional images, and omits empty optional tags", () => {
      const fullListing = makeListing({
        sku: "SLV-XML-1",
        title: `Mantel & Surround <"1890"> 'Oak'`,
        description: `Carved <oak> & brass 'details' with "patina".`,
        periodEra: `Arts & Crafts <1900> "Late" 'Era'`,
        price: 980,
        currency: "USD",
        mediaUrls: [
          "https://cdn.example.com/a.jpg?w=800&h=600",
          "https://cdn.example.com/b.jpg",
          "https://cdn.example.com/c.jpg",
        ],
        wixProductId: "wix-xml-1",
      });

      const sparseListing = makeListing({
        id: "00000000-0000-4000-8000-000000000009",
        sku: "SLV-XML-SPARSE",
        title: "Plain Stone Corbel",
        description: "Limestone corbel.",
        periodEra: "Georgian (1714-1830)",
        price: 325.25,
        currency: "USD",
        mediaUrls: [],
        wixProductId: null,
      });

      const items = buildGoogleMerchantFeedItems(
        [fullListing, sparseListing],
        "https://storefront.example.com/",
      );
      const xml = renderGoogleMerchantXml(items, {
        origin: "https://storefront.example.com/",
      });

      expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
      expect(xml).toContain('<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">');
      expect(xml).toContain(`<title>${escapeXml(DEFAULT_FEED_TITLE)}</title>`);
      expect(xml).toContain("<link>https://storefront.example.com</link>");
      expect(xml).toContain(`<description>${escapeXml(DEFAULT_FEED_DESCRIPTION)}</description>`);

      // Full item assertions
      expect(xml).toContain("<g:id>SLV-XML-1</g:id>");
      expect(xml).toContain(
        "<g:title>Mantel &amp; Surround &lt;&quot;1890&quot;&gt; &apos;Oak&apos;</g:title>",
      );
      expect(xml).toContain(
        "<g:description>Carved &lt;oak&gt; &amp; brass &apos;details&apos; with &quot;patina&quot;.</g:description>",
      );
      expect(xml).toContain(
        "<g:custom_label_1>Arts &amp; Crafts &lt;1900&gt; &quot;Late&quot; &apos;Era&apos;</g:custom_label_1>",
      );
      expect(xml).toContain(
        "<g:product_type>Architectural Salvage &gt; Arts &amp; Crafts &lt;1900&gt; &quot;Late&quot; &apos;Era&apos;</g:product_type>",
      );
      expect(xml).toContain("<g:price>980.00 USD</g:price>");
      expect(xml).toContain("<g:link>https://storefront.example.com/listings/SLV-XML-1</g:link>");
      expect(xml).toContain(
        "<g:image_link>https://cdn.example.com/a.jpg?w=800&amp;h=600</g:image_link>",
      );
      expect(xml).toContain(
        "<g:additional_image_link>https://cdn.example.com/b.jpg</g:additional_image_link>",
      );
      expect(xml).toContain(
        "<g:additional_image_link>https://cdn.example.com/c.jpg</g:additional_image_link>",
      );
      expect(xml).toContain("<g:custom_label_2>wix-xml-1</g:custom_label_2>");

      // Sparse item omits empty <g:image_link> and <g:custom_label_2>
      const sparseSectionMatch = xml.match(/<item>\s*<g:id>SLV-XML-SPARSE<\/g:id>[\s\S]*?<\/item>/);
      expect(sparseSectionMatch).not.toBeNull();
      const sparseXml = sparseSectionMatch?.[0] ?? "";
      expect(sparseXml).toContain("<g:price>325.25 USD</g:price>");
      expect(sparseXml).not.toContain("<g:image_link>");
      expect(sparseXml).not.toContain("<g:additional_image_link>");
      expect(sparseXml).not.toContain("<g:custom_label_2>");
    });
  });

  describe("renderGoogleMerchantJson", () => {
    it("emits channel metadata and feed items", () => {
      const items = buildGoogleMerchantFeedItems(
        [makeListing({ sku: "SLV-JSON-1" })],
        "https://storefront.example.com///",
      );

      const feed = renderGoogleMerchantJson(items, {
        origin: "https://storefront.example.com///",
        title: "Custom Feed Title",
        description: "Custom feed description",
        generatedAt: "2026-02-01T10:20:30.000Z",
      });

      expect(feed).toEqual({
        channel: {
          title: "Custom Feed Title",
          link: "https://storefront.example.com",
          description: "Custom feed description",
          generatedAt: "2026-02-01T10:20:30.000Z",
          itemCount: 1,
        },
        items,
      });

      const defaultFeed = renderGoogleMerchantJson(items, {
        origin: "https://storefront.example.com",
      });
      expect(defaultFeed.channel.title).toBe(DEFAULT_FEED_TITLE);
      expect(defaultFeed.channel.description).toBe(DEFAULT_FEED_DESCRIPTION);
      expect(defaultFeed.channel.itemCount).toBe(1);
      expect(Number.isNaN(Date.parse(defaultFeed.channel.generatedAt))).toBe(false);
    });
  });
});
