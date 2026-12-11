import { NextResponse } from "next/server";
import { listPublishedListings } from "./catalog.js";
import {
  buildGoogleMerchantFeedItems,
  renderGoogleMerchantJson,
  renderGoogleMerchantXml,
} from "./google-merchant-feed.js";
import { getStorefrontServices, type StorefrontServices } from "./runtime.js";

type FeedFormat = "xml" | "json";

function resolveFeedFormat(
  request: Request,
  url: URL,
): { readonly ok: true; readonly format: FeedFormat } | { readonly ok: false } {
  const formatParam = url.searchParams.get("format");
  if (formatParam !== null) {
    const normalized = formatParam.trim().toLowerCase();
    if (normalized === "xml" || normalized === "json") {
      return { ok: true, format: normalized };
    }
    return { ok: false };
  }

  const accept = request.headers.get("accept")?.toLowerCase() ?? "";
  if (
    accept.includes("application/json") &&
    !accept.includes("application/xml") &&
    !accept.includes("text/xml")
  ) {
    return { ok: true, format: "json" };
  }

  return { ok: true, format: "xml" };
}

/**
 * Handles GET requests for the Google Merchant Center product feed in XML or JSON format.
 */
export async function handleGoogleMerchantFeed(
  request: Request,
  services: StorefrontServices = getStorefrontServices(),
): Promise<NextResponse> {
  const url = new URL(request.url);
  const resolvedFormat = resolveFeedFormat(request, url);

  if (!resolvedFormat.ok) {
    return NextResponse.json(
      { error: 'Unsupported feed format. Expected "xml" or "json".' },
      { status: 400 },
    );
  }

  const origin = process.env.STOREFRONT_BASE_URL?.trim() || url.origin;
  const listings = await listPublishedListings(services.repository);
  const items = buildGoogleMerchantFeedItems(listings, origin);

  if (resolvedFormat.format === "json") {
    return NextResponse.json(renderGoogleMerchantJson(items, { origin }), {
      status: 200,
      headers: { "cache-control": "no-store" },
    });
  }

  return new NextResponse(renderGoogleMerchantXml(items, { origin }), {
    status: 200,
    headers: {
      "content-type": "application/xml; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}
