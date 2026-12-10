"use client";

import type { ReactElement } from "react";
import type { Listing } from "@salvage/types";
import { SyncStatusBadge, formatPrice } from "@salvage/ui";
import type { ListingWithSyncDetails } from "../lib/sync-service";

export interface ListingTableProps {
  readonly listings: readonly ListingWithSyncDetails[];
  readonly selectedIds: ReadonlySet<string>;
  readonly syncingIds: ReadonlySet<string>;
  readonly onToggleSelect: (id: string) => void;
  readonly onToggleSelectAll: () => void;
  readonly onEdit: (listing: Listing) => void;
  readonly onSync: (listing: Listing) => void;
}

function renderDiagnostics(item: ListingWithSyncDetails): ReactElement {
  const { listing, latestSyncEvent, readiness } = item;

  if (listing.syncStatus === "FAILED" && latestSyncEvent?.errorMessage) {
    const httpLabel =
      latestSyncEvent.httpStatus !== null
        ? `HTTP ${latestSyncEvent.httpStatus}`
        : "Network/Preflight";
    return (
      <p className="dp-diag-error" data-testid={`row-error-${listing.sku}`}>
        {latestSyncEvent.errorMessage} ({httpLabel}, retries: {latestSyncEvent.retryCount})
      </p>
    );
  }

  if (!readiness.valid) {
    const firstError = readiness.errors[0];
    return (
      <p className="dp-diag-warn">
        {readiness.errors.length} readiness issue(s)
        {firstError ? ` — ${firstError.field}: ${firstError.message}` : ""}
      </p>
    );
  }

  if (latestSyncEvent?.status === "SUCCESS") {
    return (
      <p className="dp-diag-success">
        Synced ({latestSyncEvent.catalogVersion}, HTTP {latestSyncEvent.httpStatus ?? "—"})
      </p>
    );
  }

  return <p className="dp-diag-neutral">Ready for Wix sync</p>;
}

export function ListingTable({
  listings,
  selectedIds,
  syncingIds,
  onToggleSelect,
  onToggleSelectAll,
  onEdit,
  onSync,
}: ListingTableProps): ReactElement {
  const allVisibleSelected =
    listings.length > 0 && listings.every((item) => selectedIds.has(item.listing.id));

  return (
    <section className="dp-table-card" aria-label="Staged salvage listings">
      <div className="dp-table-scroll">
        <table className="dp-table" data-testid="listings-table">
          <thead>
            <tr>
              <th scope="col" className="dp-checkbox-cell">
                <input
                  type="checkbox"
                  aria-label="Select all visible listings"
                  data-testid="select-all-listings"
                  checked={allVisibleSelected}
                  disabled={listings.length === 0}
                  onChange={onToggleSelectAll}
                />
              </th>
              <th scope="col">Item</th>
              <th scope="col">Sync Status</th>
              <th scope="col">Wix Product ID</th>
              <th scope="col">Diagnostics</th>
              <th scope="col">Actions</th>
            </tr>
          </thead>
          <tbody>
            {listings.length === 0 ? (
              <tr>
                <td colSpan={6} className="dp-empty-cell" data-testid="empty-listings-state">
                  No salvage listings match the active status filter.
                </td>
              </tr>
            ) : (
              listings.map((item) => {
                const { listing } = item;
                const isSelected = selectedIds.has(listing.id);
                const isSyncing = syncingIds.has(listing.id) || listing.syncStatus === "SYNCING";
                const syncButtonLabel = isSyncing
                  ? "Syncing..."
                  : listing.syncStatus === "SYNCED" || listing.syncStatus === "FAILED"
                    ? "Re-sync"
                    : "Sync";

                return (
                  <tr key={listing.id} data-testid={`listing-row-${listing.sku}`}>
                    <td className="dp-checkbox-cell">
                      <input
                        type="checkbox"
                        aria-label={`Select ${listing.sku}`}
                        data-testid={`select-row-${listing.sku}`}
                        checked={isSelected}
                        onChange={() => onToggleSelect(listing.id)}
                      />
                    </td>
                    <td>
                      <p className="dp-item-title">{listing.title}</p>
                      <div className="dp-item-meta">
                        <span className="dp-mono">{listing.sku}</span>
                        <span>{listing.periodEra}</span>
                        <span>{formatPrice(listing.price, listing.currency)}</span>
                      </div>
                    </td>
                    <td>
                      <SyncStatusBadge
                        status={listing.syncStatus}
                        lastSyncedAt={listing.lastSyncedAt}
                      />
                    </td>
                    <td>
                      {listing.wixProductId ? (
                        <span className="dp-mono">{listing.wixProductId}</span>
                      ) : (
                        <span>—</span>
                      )}
                    </td>
                    <td>{renderDiagnostics(item)}</td>
                    <td>
                      <div className="dp-row-actions">
                        <button
                          type="button"
                          className="dp-btn dp-btn-secondary dp-btn-sm"
                          data-testid={`edit-row-${listing.sku}`}
                          onClick={() => onEdit(listing)}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="dp-btn dp-btn-forest dp-btn-sm"
                          data-testid={`sync-row-${listing.sku}`}
                          disabled={isSyncing}
                          onClick={() => onSync(listing)}
                        >
                          {syncButtonLabel}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
