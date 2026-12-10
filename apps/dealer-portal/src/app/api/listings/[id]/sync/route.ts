import type { NextResponse } from "next/server";
import { handleSyncSingleListing } from "../../../../../lib/listing-handlers.js";

interface RouteContext {
  readonly params: Promise<{ readonly id: string }>;
}

export async function POST(_request: Request, context: RouteContext): Promise<NextResponse> {
  const { id } = await context.params;
  return handleSyncSingleListing(id);
}
