import {
  ListingNotFoundError,
  type ListListingsFilter,
  type ListingRepositoryContract,
} from "@salvage/db";
import {
  type Listing,
  type SyncEvent,
  type ValidationFieldError,
  type ValidationResult,
  type WixCatalogMode,
  type WixSyncReadyListing,
} from "@salvage/types";
import {
  WixApiError,
  WixNetworkError,
  preflightListingForWix,
  type WixUpsertResult,
} from "@salvage/wix-client";
import { type DealerPortalServices } from "./runtime.js";

export interface ListingWithSyncDetails {
  readonly listing: Listing;
  readonly latestSyncEvent: SyncEvent | null;
  readonly readiness: ValidationResult<WixSyncReadyListing>;
}

export interface SyncListingOutcome {
  readonly ok: boolean;
  readonly listing: Listing;
  readonly syncEvent: SyncEvent | null;
  readonly wixProductId: string | null;
  readonly catalogVersion: WixCatalogMode | null;
  readonly httpStatus: number | null;
  readonly retryCount: number;
  readonly errorMessage: string | null;
  readonly validationErrors?: readonly ValidationFieldError[];
}

export interface BatchSyncOutcome {
  readonly total: number;
  readonly succeeded: number;
  readonly failed: number;
  readonly results: readonly SyncListingOutcome[];
}

/**
 * Lists listings matching an optional filter enriched with their latest sync event and Wix readiness status.
 */
export async function listListingsWithDetails(
  repository: ListingRepositoryContract,
  filter?: ListListingsFilter,
): Promise<ListingWithSyncDetails[]> {
  const listings = await repository.list(filter);

  return Promise.all(
    listings.map(async (listing) => {
      const events = await repository.listSyncEvents(listing.id);
      return {
        listing,
        latestSyncEvent: events[0] ?? null,
        readiness: preflightListingForWix(listing),
      };
    }),
  );
}

/**
 * Orchestrates preflight validation, state transitions, Wix upsert, and sync audit logging for a single listing.
 */
export async function syncSingleListing(
  listingId: string,
  services: DealerPortalServices,
): Promise<SyncListingOutcome> {
  const listing = await services.repository.findById(listingId);
  if (!listing) {
    throw new ListingNotFoundError(listingId);
  }

  const preflight = preflightListingForWix(listing);
  if (!preflight.valid) {
    return {
      ok: false,
      listing,
      syncEvent: null,
      wixProductId: listing.wixProductId,
      catalogVersion: null,
      httpStatus: null,
      retryCount: 0,
      errorMessage: "Listing failed Wix sync readiness validation",
      validationErrors: preflight.errors,
    };
  }

  await services.repository.transitionSyncStatus(listing.id, "SYNCING");

  let detectedMode: WixCatalogMode | null = null;
  let upsertResult: WixUpsertResult;

  try {
    detectedMode = await services.wixClient.detectCatalogVersion();
    upsertResult = await services.wixClient.upsertListing(listing);
  } catch (error) {
    const apiError =
      error instanceof WixApiError
        ? error
        : error instanceof Error &&
            error.name === "WixApiError" &&
            typeof (error as { status?: unknown }).status === "number"
          ? (error as unknown as { readonly status: number; readonly retryCount?: number })
          : null;
    const networkError =
      error instanceof WixNetworkError
        ? error
        : error instanceof Error &&
            error.name === "WixNetworkError" &&
            typeof (error as { retryCount?: unknown }).retryCount === "number"
          ? (error as unknown as { readonly retryCount: number })
          : null;
    const httpStatus = apiError ? apiError.status : null;
    const retryCount =
      apiError && typeof apiError.retryCount === "number"
        ? apiError.retryCount
        : networkError
          ? networkError.retryCount
          : 0;
    const errorMessage = error instanceof Error ? error.message : String(error);
    const catalogVersion: WixCatalogMode = detectedMode ?? "V3";

    const failedListing = await services.repository.transitionSyncStatus(listing.id, "FAILED");
    const syncEvent = await services.repository.recordSyncEvent({
      listingId: listing.id,
      catalogVersion,
      status: "FAILED",
      httpStatus,
      retryCount,
      errorMessage,
    });

    return {
      ok: false,
      listing: failedListing,
      syncEvent,
      wixProductId: failedListing.wixProductId,
      catalogVersion,
      httpStatus,
      retryCount,
      errorMessage,
    };
  }

  const syncedListing = await services.repository.transitionSyncStatus(listing.id, "SYNCED", {
    wixProductId: upsertResult.wixProductId,
    lastSyncedAt: new Date().toISOString(),
  });

  const syncEvent = await services.repository.recordSyncEvent({
    listingId: listing.id,
    catalogVersion: upsertResult.catalogVersion,
    status: "SUCCESS",
    httpStatus: upsertResult.httpStatus,
    retryCount: upsertResult.retryCount,
    errorMessage: null,
  });

  return {
    ok: true,
    listing: syncedListing,
    syncEvent,
    wixProductId: upsertResult.wixProductId,
    catalogVersion: upsertResult.catalogVersion,
    httpStatus: upsertResult.httpStatus,
    retryCount: upsertResult.retryCount,
    errorMessage: null,
  };
}

/**
 * Sequentially syncs either an explicit list of listing IDs or all READY and FAILED listings.
 */
export async function syncBatchListings(
  listingIds: readonly string[] | undefined,
  services: DealerPortalServices,
): Promise<BatchSyncOutcome> {
  const targetIds =
    listingIds && listingIds.length > 0
      ? Array.from(new Set(listingIds))
      : (await services.repository.list())
          .filter((item) => item.syncStatus === "READY" || item.syncStatus === "FAILED")
          .map((item) => item.id);

  const results: SyncListingOutcome[] = [];
  for (const id of targetIds) {
    const outcome = await syncSingleListing(id, services);
    results.push(outcome);
  }

  const succeeded = results.filter((result) => result.ok).length;
  const failed = results.length - succeeded;

  return {
    total: results.length,
    succeeded,
    failed,
    results,
  };
}
