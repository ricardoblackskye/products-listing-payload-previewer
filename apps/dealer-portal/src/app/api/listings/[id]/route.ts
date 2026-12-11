import type { NextResponse } from "next/server";
import {
  handleDeleteListing,
  handleGetListing,
  handleUpdateListing,
} from "../../../../lib/listing-handlers.js";

interface RouteContext {
  readonly params: Promise<{ readonly id: string }>;
}

export async function GET(_request: Request, context: RouteContext): Promise<NextResponse> {
  const { id } = await context.params;
  return handleGetListing(id);
}

export async function PATCH(request: Request, context: RouteContext): Promise<NextResponse> {
  const { id } = await context.params;
  return handleUpdateListing(id, request);
}

export async function DELETE(_request: Request, context: RouteContext): Promise<NextResponse> {
  const { id } = await context.params;
  return handleDeleteListing(id);
}
