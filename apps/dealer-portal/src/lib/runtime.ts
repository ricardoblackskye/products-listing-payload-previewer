import {
  createDbClient,
  createListingRepository,
  type DbClientHandle,
  type ListingRepositoryContract,
} from "@salvage/db";
import { createWixClientFromEnv, type WixClient } from "@salvage/wix-client";

export interface DealerPortalServices {
  readonly repository: ListingRepositoryContract;
  readonly wixClient: WixClient;
}

const globalForDealerPortal = globalThis as typeof globalThis & {
  __salvageDealerPortalDb?: DbClientHandle;
  __salvageDealerPortalWixClient?: WixClient;
};

/**
 * Returns the HMR-safe singleton database client for the dealer portal.
 */
export function getDbClient(): DbClientHandle {
  if (!globalForDealerPortal.__salvageDealerPortalDb) {
    globalForDealerPortal.__salvageDealerPortalDb = createDbClient();
  }
  return globalForDealerPortal.__salvageDealerPortalDb;
}

/**
 * Returns a listing repository bound to the singleton database client.
 */
export function getListingRepository(): ListingRepositoryContract {
  return createListingRepository(getDbClient().db);
}

/**
 * Returns the HMR-safe singleton Wix client so catalog version caching persists across requests.
 */
export function getWixClient(): WixClient {
  if (!globalForDealerPortal.__salvageDealerPortalWixClient) {
    globalForDealerPortal.__salvageDealerPortalWixClient = createWixClientFromEnv();
  }
  return globalForDealerPortal.__salvageDealerPortalWixClient;
}

/**
 * Resolves the default server-side services used by dealer portal route handlers and actions.
 */
export function getDealerPortalServices(): DealerPortalServices {
  return {
    repository: getListingRepository(),
    wixClient: getWixClient(),
  };
}
