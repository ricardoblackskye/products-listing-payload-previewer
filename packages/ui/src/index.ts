import type {
  Listing,
  SyncStatus,
  ValidationFieldError,
  WorkspacePackageInfo,
} from "@salvage/types";

export const UI_PACKAGE_INFO: WorkspacePackageInfo = {
  name: "@salvage/ui",
  ready: true,
};

export interface ListingCardProps {
  readonly listing: Pick<
    Listing,
    | "sku"
    | "title"
    | "price"
    | "currency"
    | "periodEra"
    | "dimensions"
    | "conditionGrade"
    | "mediaUrls"
  >;
}

export interface SyncStatusBadgeProps {
  readonly status: SyncStatus;
  readonly lastSyncedAt: Listing["lastSyncedAt"];
}

export interface ValidationAlertListProps {
  readonly errors: readonly ValidationFieldError[];
}
