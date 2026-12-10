import type { NextResponse } from "next/server";
import { handleBatchSyncListings } from "../../../../lib/listing-handlers.js";

export async function POST(request: Request): Promise<NextResponse> {
  return handleBatchSyncListings(request);
}
