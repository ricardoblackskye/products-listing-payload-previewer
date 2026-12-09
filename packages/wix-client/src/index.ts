import {
  validateForWixSync,
  type Listing,
  type ValidationResult,
  type WixCatalogMode,
  type WixSyncReadyListing,
  type WixV3ProductWithInventoryResponse,
  type WorkspacePackageInfo,
} from "@salvage/types";

export const WIX_CLIENT_PACKAGE_INFO: WorkspacePackageInfo = {
  name: "@salvage/wix-client",
  ready: true,
};

export function preflightListingForWix(listing: Listing): ValidationResult<WixSyncReadyListing> {
  return validateForWixSync(listing);
}

export interface WixClientContract {
  detectCatalogVersion(): Promise<WixCatalogMode>;
  upsertListing(listing: Listing): Promise<WixV3ProductWithInventoryResponse["product"]>;
}
