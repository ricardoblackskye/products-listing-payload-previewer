import {
  DuplicateSkuError,
  InvalidSyncStateTransitionError,
  ListingNotFoundError,
  type ListListingsFilter,
} from "@salvage/db";
import {
  CreateListingInputSchema,
  SyncStatusSchema,
  UpdateListingInputSchema,
  formatZodErrors,
} from "@salvage/types";
import { preflightListingForWix } from "@salvage/wix-client";
import { NextResponse } from "next/server";
import { getDealerPortalServices, type DealerPortalServices } from "./runtime.js";
import { listListingsWithDetails, syncBatchListings, syncSingleListing } from "./sync-service.js";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isValidUuid(id: string): boolean {
  return UUID_REGEX.test(id);
}

function invalidListingIdResponse(): NextResponse {
  return NextResponse.json({ error: "Invalid listing ID format" }, { status: 400 });
}

type JsonParseResult =
  | { readonly ok: true; readonly data: unknown }
  | { readonly ok: false; readonly response: NextResponse };

async function parseJsonBody(request: Request): Promise<JsonParseResult> {
  try {
    const data = (await request.json()) as unknown;
    return { ok: true, data };
  } catch {
    return {
      ok: false,
      response: NextResponse.json({ error: "Malformed JSON request body" }, { status: 400 }),
    };
  }
}

function mapKnownRepositoryError(error: unknown): NextResponse | null {
  if (error instanceof ListingNotFoundError) {
    return NextResponse.json({ error: error.message }, { status: 404 });
  }
  if (error instanceof DuplicateSkuError) {
    return NextResponse.json({ error: error.message, code: "DUPLICATE_SKU" }, { status: 409 });
  }
  if (error instanceof InvalidSyncStateTransitionError) {
    return NextResponse.json(
      { error: error.message, code: "INVALID_SYNC_TRANSITION" },
      { status: 409 },
    );
  }
  return null;
}

/**
 * Handles GET /api/listings with optional syncStatus filtering.
 */
export async function handleListListings(
  request: Request,
  services: DealerPortalServices = getDealerPortalServices(),
): Promise<NextResponse> {
  const url = new URL(request.url, "http://localhost");
  const rawSyncStatus = url.searchParams.get("syncStatus");

  let filter: ListListingsFilter | undefined;
  if (rawSyncStatus !== null) {
    const parsedStatus = SyncStatusSchema.safeParse(rawSyncStatus);
    if (!parsedStatus.success) {
      return NextResponse.json(
        {
          error: "Invalid syncStatus query parameter",
          errors: formatZodErrors(parsedStatus.error),
        },
        { status: 400 },
      );
    }
    filter = { syncStatus: parsedStatus.data };
  }

  const listings = await listListingsWithDetails(services.repository, filter);
  return NextResponse.json({ listings }, { status: 200 });
}

/**
 * Handles POST /api/listings to validate and create a new salvage listing.
 */
export async function handleCreateListing(
  request: Request,
  services: DealerPortalServices = getDealerPortalServices(),
): Promise<NextResponse> {
  const json = await parseJsonBody(request);
  if (!json.ok) {
    return json.response;
  }

  const parsed = CreateListingInputSchema.safeParse(json.data);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Invalid listing payload",
        errors: formatZodErrors(parsed.error),
      },
      { status: 400 },
    );
  }

  try {
    const listing = await services.repository.create(parsed.data);
    return NextResponse.json(
      {
        listing,
        readiness: preflightListingForWix(listing),
      },
      { status: 201 },
    );
  } catch (error) {
    const mapped = mapKnownRepositoryError(error);
    if (mapped) {
      return mapped;
    }
    throw error;
  }
}

/**
 * Handles GET /api/listings/:id returning listing details, sync history, and Wix readiness.
 */
export async function handleGetListing(
  id: string,
  services: DealerPortalServices = getDealerPortalServices(),
): Promise<NextResponse> {
  if (!isValidUuid(id)) {
    return invalidListingIdResponse();
  }

  const listing = await services.repository.findById(id);
  if (!listing) {
    return NextResponse.json({ error: new ListingNotFoundError(id).message }, { status: 404 });
  }

  const syncEvents = await services.repository.listSyncEvents(id);
  return NextResponse.json(
    {
      listing,
      syncEvents,
      readiness: preflightListingForWix(listing),
    },
    { status: 200 },
  );
}

/**
 * Handles PATCH /api/listings/:id to partially update listing fields or sync status.
 */
export async function handleUpdateListing(
  id: string,
  request: Request,
  services: DealerPortalServices = getDealerPortalServices(),
): Promise<NextResponse> {
  if (!isValidUuid(id)) {
    return invalidListingIdResponse();
  }

  const json = await parseJsonBody(request);
  if (!json.ok) {
    return json.response;
  }

  const parsed = UpdateListingInputSchema.safeParse(json.data);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Invalid listing payload",
        errors: formatZodErrors(parsed.error),
      },
      { status: 400 },
    );
  }

  try {
    const listing = await services.repository.update(id, parsed.data);
    return NextResponse.json(
      {
        listing,
        readiness: preflightListingForWix(listing),
      },
      { status: 200 },
    );
  } catch (error) {
    const mapped = mapKnownRepositoryError(error);
    if (mapped) {
      return mapped;
    }
    throw error;
  }
}

/**
 * Handles DELETE /api/listings/:id to remove a listing by UUID.
 */
export async function handleDeleteListing(
  id: string,
  services: DealerPortalServices = getDealerPortalServices(),
): Promise<NextResponse> {
  if (!isValidUuid(id)) {
    return invalidListingIdResponse();
  }

  const deleted = await services.repository.deleteById(id);
  if (!deleted) {
    return NextResponse.json({ error: new ListingNotFoundError(id).message }, { status: 404 });
  }

  return NextResponse.json({ deleted: true }, { status: 200 });
}

/**
 * Handles POST /api/listings/:id/sync to validate and push a single listing to Wix.
 */
export async function handleSyncSingleListing(
  id: string,
  services: DealerPortalServices = getDealerPortalServices(),
): Promise<NextResponse> {
  if (!isValidUuid(id)) {
    return invalidListingIdResponse();
  }

  try {
    const outcome = await syncSingleListing(id, services);
    if (outcome.ok) {
      return NextResponse.json(outcome, { status: 200 });
    }
    if (outcome.validationErrors) {
      return NextResponse.json(outcome, { status: 422 });
    }
    return NextResponse.json(outcome, { status: 502 });
  } catch (error) {
    const mapped = mapKnownRepositoryError(error);
    if (mapped) {
      return mapped;
    }
    throw error;
  }
}

/**
 * Handles POST /api/listings/sync to batch-sync explicit listingIds or all READY/FAILED listings.
 */
export async function handleBatchSyncListings(
  request: Request,
  services: DealerPortalServices = getDealerPortalServices(),
): Promise<NextResponse> {
  const rawBody = await request.text();
  let parsedBody: unknown = {};

  if (rawBody.trim().length > 0) {
    try {
      parsedBody = JSON.parse(rawBody) as unknown;
    } catch {
      return NextResponse.json({ error: "Malformed JSON request body" }, { status: 400 });
    }
  }

  if (typeof parsedBody !== "object" || parsedBody === null || Array.isArray(parsedBody)) {
    return NextResponse.json({ error: "Invalid batch sync payload" }, { status: 400 });
  }

  const rawListingIds = (parsedBody as Record<string, unknown>).listingIds;
  let listingIds: readonly string[] | undefined;

  if (rawListingIds !== undefined) {
    if (
      !Array.isArray(rawListingIds) ||
      !rawListingIds.every((item): item is string => typeof item === "string" && isValidUuid(item))
    ) {
      return NextResponse.json(
        { error: "listingIds must be an array of valid UUID strings" },
        { status: 400 },
      );
    }
    listingIds = rawListingIds;
  }

  try {
    const outcome = await syncBatchListings(listingIds, services);
    return NextResponse.json(outcome, { status: 200 });
  } catch (error) {
    const mapped = mapKnownRepositoryError(error);
    if (mapped) {
      return mapped;
    }
    throw error;
  }
}
