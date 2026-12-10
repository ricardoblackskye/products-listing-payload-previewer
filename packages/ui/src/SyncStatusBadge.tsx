import type { CSSProperties, ReactElement } from "react";
import type { Listing, SyncStatus } from "@salvage/types";
import { SYNC_STATUS_LABELS, formatSyncTimestamp } from "./formatters.js";

/** Props for displaying a listing's Wix synchronization status and timestamp. */
export interface SyncStatusBadgeProps {
  readonly status: SyncStatus;
  readonly lastSyncedAt: Listing["lastSyncedAt"];
  readonly className?: string;
}

const CONTAINER_STYLE: CSSProperties = {
  display: "inline-flex",
  flexWrap: "wrap",
  alignItems: "center",
  gap: "8px",
  fontFamily: 'ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
};

const PILL_BASE_STYLE: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  padding: "2px 10px",
  borderRadius: "9999px",
  border: "1px solid transparent",
  fontSize: "0.75rem",
  fontWeight: 600,
  lineHeight: 1.5,
  letterSpacing: "0.01em",
};

const SYNC_STATUS_STYLES: Readonly<Record<SyncStatus, CSSProperties>> = {
  DRAFT: {
    backgroundColor: "#f1f5f9",
    color: "#334155",
    borderColor: "#cbd5e1",
  },
  READY: {
    backgroundColor: "#eff6ff",
    color: "#1d4ed8",
    borderColor: "#bfdbfe",
  },
  SYNCING: {
    backgroundColor: "#fffbeb",
    color: "#b45309",
    borderColor: "#fde68a",
  },
  SYNCED: {
    backgroundColor: "#ecfdf5",
    color: "#047857",
    borderColor: "#a7f3d0",
  },
  FAILED: {
    backgroundColor: "#fef2f2",
    color: "#b91c1c",
    borderColor: "#fecaca",
  },
};

const TIMESTAMP_STYLE: CSSProperties = {
  fontSize: "0.75rem",
  color: "#57534e",
  lineHeight: 1.4,
};

/** Pure RSC-compatible badge showing current Wix sync state and last synced UTC timestamp. */
export function SyncStatusBadge({
  status,
  lastSyncedAt,
  className,
}: SyncStatusBadgeProps): ReactElement {
  const trimmedClassName = className?.trim();
  const rootClassName = trimmedClassName
    ? `salvage-sync-status-badge ${trimmedClassName}`
    : "salvage-sync-status-badge";
  const formattedTimestamp = formatSyncTimestamp(lastSyncedAt);
  const pillStyle: CSSProperties = {
    ...PILL_BASE_STYLE,
    ...SYNC_STATUS_STYLES[status],
  };

  return (
    <div
      data-testid="sync-status-badge"
      data-status={status}
      role="status"
      aria-live="polite"
      className={rootClassName}
      style={CONTAINER_STYLE}
    >
      <span data-testid="sync-status-label" style={pillStyle}>
        {SYNC_STATUS_LABELS[status]}
      </span>
      <span data-testid="sync-status-timestamp" style={TIMESTAMP_STYLE}>
        {formattedTimestamp && lastSyncedAt ? (
          <>
            Last synced <time dateTime={lastSyncedAt}>{formattedTimestamp}</time>
          </>
        ) : (
          "Not synced yet"
        )}
      </span>
    </div>
  );
}
