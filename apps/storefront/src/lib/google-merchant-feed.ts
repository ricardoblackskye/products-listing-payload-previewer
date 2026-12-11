import type { ConditionGrade, Listing } from "@salvage/types";

export const DEFAULT_FEED_TITLE = "Salvage Hub — Architectural Salvage Catalog";
export const DEFAULT_FEED_DESCRIPTION =
  "Curated architectural salvage and antique fixtures synchronized with Wix Stores.";

export interface GoogleMerchantFeedItem {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly link: string;
  readonly image_link: string;
  readonly additional_image_link: readonly string[];
  readonly availability: "in_stock";
  readonly price: string;
  readonly condition: "used";
  readonly brand: "Salvage Hub";
  readonly mpn: string;
  readonly product_type: string;
  readonly custom_label_0: ConditionGrade;
  readonly custom_label_1: string;
  readonly custom_label_2: string;
}

export interface GoogleMerchantFeedRenderOptions {
  readonly origin: string;
  readonly title?: string;
  readonly description?: string;
  readonly generatedAt?: string;
}

export interface GoogleMerchantJsonFeed {
  readonly channel: {
    readonly title: string;
    readonly link: string;
    readonly description: string;
    readonly generatedAt: string;
    readonly itemCount: number;
  };
  readonly items: readonly GoogleMerchantFeedItem[];
}

function normalizeOrigin(origin: string): string {
  return origin.trim().replace(/\/+$/, "");
}

/**
 * Escapes special XML characters in text content.
 */
export function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

/**
 * Maps `SYNCED` listings into Google Merchant Center feed items.
 */
export function buildGoogleMerchantFeedItems(
  listings: readonly Listing[],
  origin: string,
): GoogleMerchantFeedItem[] {
  const normalizedOrigin = normalizeOrigin(origin);

  return listings
    .filter((listing) => listing.syncStatus === "SYNCED")
    .map((listing) => ({
      id: listing.sku,
      title: listing.title,
      description: listing.description,
      link: `${normalizedOrigin}/listings/${encodeURIComponent(listing.sku)}`,
      image_link: listing.mediaUrls[0] ?? "",
      additional_image_link: listing.mediaUrls.slice(1),
      availability: "in_stock",
      price: `${listing.price.toFixed(2)} ${listing.currency}`,
      condition: "used",
      brand: "Salvage Hub",
      mpn: listing.sku,
      product_type: `Architectural Salvage > ${listing.periodEra}`,
      custom_label_0: listing.conditionGrade,
      custom_label_1: listing.periodEra,
      custom_label_2: listing.wixProductId ?? "",
    }));
}

function renderXmlItem(item: GoogleMerchantFeedItem): string {
  const lines = [
    "    <item>",
    `      <g:id>${escapeXml(item.id)}</g:id>`,
    `      <g:title>${escapeXml(item.title)}</g:title>`,
    `      <g:description>${escapeXml(item.description)}</g:description>`,
    `      <g:link>${escapeXml(item.link)}</g:link>`,
  ];

  if (item.image_link.length > 0) {
    lines.push(`      <g:image_link>${escapeXml(item.image_link)}</g:image_link>`);
  }

  for (const extraUrl of item.additional_image_link) {
    lines.push(`      <g:additional_image_link>${escapeXml(extraUrl)}</g:additional_image_link>`);
  }

  lines.push(
    `      <g:availability>${escapeXml(item.availability)}</g:availability>`,
    `      <g:price>${escapeXml(item.price)}</g:price>`,
    `      <g:condition>${escapeXml(item.condition)}</g:condition>`,
    `      <g:brand>${escapeXml(item.brand)}</g:brand>`,
    `      <g:mpn>${escapeXml(item.mpn)}</g:mpn>`,
    `      <g:product_type>${escapeXml(item.product_type)}</g:product_type>`,
    `      <g:custom_label_0>${escapeXml(item.custom_label_0)}</g:custom_label_0>`,
    `      <g:custom_label_1>${escapeXml(item.custom_label_1)}</g:custom_label_1>`,
  );

  if (item.custom_label_2.length > 0) {
    lines.push(`      <g:custom_label_2>${escapeXml(item.custom_label_2)}</g:custom_label_2>`);
  }

  lines.push("    </item>");
  return lines.join("\n");
}

/**
 * Renders Google Merchant Center feed items as UTF-8 RSS 2.0 XML.
 */
export function renderGoogleMerchantXml(
  items: readonly GoogleMerchantFeedItem[],
  options: GoogleMerchantFeedRenderOptions,
): string {
  const channelTitle = options.title ?? DEFAULT_FEED_TITLE;
  const channelLink = normalizeOrigin(options.origin);
  const channelDescription = options.description ?? DEFAULT_FEED_DESCRIPTION;
  const renderedItems = items.map(renderXmlItem);

  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">',
    "  <channel>",
    `    <title>${escapeXml(channelTitle)}</title>`,
    `    <link>${escapeXml(channelLink)}</link>`,
    `    <description>${escapeXml(channelDescription)}</description>`,
    ...renderedItems,
    "  </channel>",
    "</rss>",
  ];

  return lines.join("\n");
}

/**
 * Renders Google Merchant Center feed items as a structured JSON feed payload.
 */
export function renderGoogleMerchantJson(
  items: readonly GoogleMerchantFeedItem[],
  options: GoogleMerchantFeedRenderOptions,
): GoogleMerchantJsonFeed {
  return {
    channel: {
      title: options.title ?? DEFAULT_FEED_TITLE,
      link: normalizeOrigin(options.origin),
      description: options.description ?? DEFAULT_FEED_DESCRIPTION,
      generatedAt: options.generatedAt ?? new Date().toISOString(),
      itemCount: items.length,
    },
    items: [...items],
  };
}
