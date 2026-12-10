import type { WorkspacePackageInfo } from "@salvage/types";

export const UI_PACKAGE_INFO: WorkspacePackageInfo = {
  name: "@salvage/ui",
  ready: true,
};

export {
  CONDITION_GRADE_LABELS,
  SYNC_STATUS_LABELS,
  formatDimensions,
  formatPrice,
  formatSyncTimestamp,
} from "./formatters.js";

export { ListingCard, type ListingCardProps } from "./ListingCard.js";
export { SyncStatusBadge, type SyncStatusBadgeProps } from "./SyncStatusBadge.js";
export { ValidationAlertList, type ValidationAlertListProps } from "./ValidationAlertList.js";
