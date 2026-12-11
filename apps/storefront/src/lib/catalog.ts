import type { ListingRepositoryContract } from "@salvage/db";
import type { ConditionGrade, Listing } from "@salvage/types";

export interface CatalogFilter {
  readonly query?: string;
  readonly conditionGrade?: ConditionGrade;
}

/**
 * Lists published (`SYNCED`) listings, optionally filtered by condition grade and search query.
 */
export async function listPublishedListings(
  repository: ListingRepositoryContract,
  filter?: CatalogFilter,
): Promise<Listing[]> {
  const listings = await repository.list({ syncStatus: "SYNCED" });
  const normalizedQuery = filter?.query?.trim().toLowerCase() ?? "";
  const conditionGrade = filter?.conditionGrade;

  return listings.filter((listing) => {
    if (listing.syncStatus !== "SYNCED") {
      return false;
    }

    if (conditionGrade && listing.conditionGrade !== conditionGrade) {
      return false;
    }

    if (normalizedQuery.length > 0) {
      const searchable = [listing.sku, listing.title, listing.periodEra, listing.description];
      const matches = searchable.some((field) => field.toLowerCase().includes(normalizedQuery));
      if (!matches) {
        return false;
      }
    }

    return true;
  });
}

/**
 * Finds a single published (`SYNCED`) listing by SKU, returning `null` if missing or unpublished.
 */
export async function getPublishedListingBySku(
  repository: ListingRepositoryContract,
  sku: string,
): Promise<Listing | null> {
  const trimmedSku = sku.trim();
  if (trimmedSku.length === 0) {
    return null;
  }

  const listing = await repository.findBySku(trimmedSku);
  if (listing === null || listing.syncStatus !== "SYNCED") {
    return null;
  }

  return listing;
}
