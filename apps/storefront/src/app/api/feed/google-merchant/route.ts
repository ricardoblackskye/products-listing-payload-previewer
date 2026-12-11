import type { NextResponse } from "next/server";
import { handleGoogleMerchantFeed } from "../../../../lib/feed-handlers.js";

export async function GET(request: Request): Promise<NextResponse> {
  return handleGoogleMerchantFeed(request);
}
