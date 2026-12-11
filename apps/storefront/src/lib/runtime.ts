import {
  createDbClient,
  createListingRepository,
  type DbClientHandle,
  type ListingRepositoryContract,
} from "@salvage/db";

export interface StorefrontServices {
  readonly repository: ListingRepositoryContract;
}

const globalForStorefront = globalThis as typeof globalThis & {
  __salvageStorefrontDb?: DbClientHandle;
};

/**
 * Returns the HMR-safe singleton database client for the storefront.
 */
export function getDbClient(): DbClientHandle {
  if (!globalForStorefront.__salvageStorefrontDb) {
    globalForStorefront.__salvageStorefrontDb = createDbClient();
  }
  return globalForStorefront.__salvageStorefrontDb;
}

/**
 * Returns a listing repository bound to the singleton database client.
 */
export function getListingRepository(): ListingRepositoryContract {
  return createListingRepository(getDbClient().db);
}

/**
 * Resolves the default server-side services used by storefront route handlers and pages.
 */
export function getStorefrontServices(): StorefrontServices {
  return {
    repository: getListingRepository(),
  };
}
