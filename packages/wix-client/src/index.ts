import {
  validateForWixSync,
  type Listing,
  type ValidationResult,
  type WixSyncReadyListing,
  type WorkspacePackageInfo,
} from "@salvage/types";
import type { WixClient } from "./client.js";

export const WIX_CLIENT_PACKAGE_INFO: WorkspacePackageInfo = {
  name: "@salvage/wix-client",
  ready: true,
};

export function preflightListingForWix(listing: Listing): ValidationResult<WixSyncReadyListing> {
  return validateForWixSync(listing);
}

export type WixClientContract = Pick<WixClient, "detectCatalogVersion" | "upsertListing">;

export * from "./errors.js";
export * from "./mappers.js";
export * from "./retry.js";
export * from "./client.js";
