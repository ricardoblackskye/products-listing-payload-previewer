import type { ReactElement } from "react";
import { DealerPortalWorkspace } from "../components/DealerPortalWorkspace";
import { getListingRepository } from "../lib/runtime";
import { listListingsWithDetails, type ListingWithSyncDetails } from "../lib/sync-service";

export const dynamic = "force-dynamic";

export default async function DealerPortalPage(): Promise<ReactElement> {
  let initialListings: ListingWithSyncDetails[] = [];
  let initialLoadError: string | null = null;

  try {
    initialListings = await listListingsWithDetails(getListingRepository());
  } catch (error) {
    initialLoadError =
      error instanceof Error ? error.message : "Failed to load staged listings from database.";
  }

  return (
    <DealerPortalWorkspace initialListings={initialListings} initialLoadError={initialLoadError} />
  );
}
