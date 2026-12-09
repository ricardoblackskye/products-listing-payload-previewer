import { DB_PACKAGE_INFO } from "@salvage/db";
import type {
  CreateListingInput,
  Listing,
  ValidationResult,
  WixSyncReadyListing,
  WorkspacePackageInfo,
} from "@salvage/types";
import { UI_PACKAGE_INFO } from "@salvage/ui";
import { WIX_CLIENT_PACKAGE_INFO, preflightListingForWix } from "@salvage/wix-client";

export const DEALER_PORTAL_APP_INFO: WorkspacePackageInfo = {
  name: "@salvage/dealer-portal",
  ready: DB_PACKAGE_INFO.ready && UI_PACKAGE_INFO.ready && WIX_CLIENT_PACKAGE_INFO.ready,
};

export type DealerListingDraft = CreateListingInput;

export function checkDealerListingReadiness(
  listing: Listing,
): ValidationResult<WixSyncReadyListing> {
  return preflightListingForWix(listing);
}
