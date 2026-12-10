import type { NextResponse } from "next/server";
import { handleCreateListing, handleListListings } from "../../../lib/listing-handlers.js";

export async function GET(request: Request): Promise<NextResponse> {
  return handleListListings(request);
}

export async function POST(request: Request): Promise<NextResponse> {
  return handleCreateListing(request);
}
