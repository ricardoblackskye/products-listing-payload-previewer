import type {
  CreateListingInput,
  Listing,
  SyncEvent,
  SyncStatus,
  WorkspacePackageInfo,
} from "@salvage/types";

export const DB_PACKAGE_INFO: WorkspacePackageInfo = {
  name: "@salvage/db",
  ready: true,
};

export interface ListingRepositoryContract {
  findBySku(sku: Listing["sku"]): Promise<Listing | null>;
  create(input: CreateListingInput): Promise<Listing>;
  updateSyncStatus(
    id: Listing["id"],
    status: SyncStatus,
    wixProductId?: string | null,
  ): Promise<Listing>;
  recordSyncEvent(event: Omit<SyncEvent, "id" | "createdAt">): Promise<SyncEvent>;
}
