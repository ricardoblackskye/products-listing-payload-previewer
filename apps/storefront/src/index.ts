import { DB_PACKAGE_INFO } from "@salvage/db";
import type { Listing, WorkspacePackageInfo } from "@salvage/types";
import { UI_PACKAGE_INFO, type ListingCardProps } from "@salvage/ui";

export const STOREFRONT_APP_INFO: WorkspacePackageInfo = {
  name: "@salvage/storefront",
  ready: DB_PACKAGE_INFO.ready && UI_PACKAGE_INFO.ready,
};

export function toStorefrontCardProps(listing: Listing): ListingCardProps {
  return {
    listing: {
      sku: listing.sku,
      title: listing.title,
      price: listing.price,
      currency: listing.currency,
      periodEra: listing.periodEra,
      dimensions: listing.dimensions,
      conditionGrade: listing.conditionGrade,
      mediaUrls: listing.mediaUrls,
    },
  };
}
