import type { ConditionGrade, Dimensions, SyncStatus } from "@salvage/types";

/** Human-readable display labels for salvage condition grades. */
export const CONDITION_GRADE_LABELS: Readonly<Record<ConditionGrade, string>> = {
  EXCELLENT: "Excellent",
  VERY_GOOD: "Very Good",
  GOOD: "Good",
  FAIR: "Fair",
  RESTORATION_REQUIRED: "Restoration Required",
};

/** Human-readable display labels for Wix catalog sync statuses. */
export const SYNC_STATUS_LABELS: Readonly<Record<SyncStatus, string>> = {
  DRAFT: "Draft",
  READY: "Ready to Sync",
  SYNCING: "Syncing",
  SYNCED: "Synced",
  FAILED: "Sync Failed",
};

/** Format a numeric listing price as a localized currency string, with ISO code fallback. */
export function formatPrice(price: number, currency: string, locale = "en-US"): string {
  try {
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency,
    }).format(price);
  } catch {
    return `${currency} ${price.toFixed(2)}`;
  }
}

/** Format physical dimensions (W × H × D unit) and optional weight in kg. */
export function formatDimensions(dimensions: Dimensions): string {
  const base = `${dimensions.width} × ${dimensions.height} × ${dimensions.depth} ${dimensions.unit}`;
  if (dimensions.weightKg !== undefined) {
    return `${base} · ${dimensions.weightKg} kg`;
  }
  return base;
}

/** Format an ISO-8601 sync timestamp into a deterministic UTC display string, or null when unset. */
export function formatSyncTimestamp(lastSyncedAt: string | null): string | null {
  if (!lastSyncedAt || !lastSyncedAt.trim()) {
    return null;
  }

  const trimmed = lastSyncedAt.trim();
  const date = new Date(trimmed);
  if (Number.isNaN(date.getTime())) {
    return trimmed;
  }

  return `${new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(date)} UTC`;
}
