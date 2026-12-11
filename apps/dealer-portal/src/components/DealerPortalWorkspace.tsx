"use client";

import { type ReactElement, useMemo, useState } from "react";
import type { Listing, SyncStatus, ValidationFieldError } from "@salvage/types";
import type {
  BatchSyncOutcome,
  ListingWithSyncDetails,
  SyncListingOutcome,
} from "../lib/sync-service";
import { ListingEditor } from "./ListingEditor";
import { ListingTable } from "./ListingTable";

export interface DealerPortalWorkspaceProps {
  readonly initialListings: readonly ListingWithSyncDetails[];
  readonly initialLoadError?: string | null;
}

type StatusFilter = "ALL" | SyncStatus;

type EditorState =
  { readonly mode: "create" } | { readonly mode: "edit"; readonly listing: Listing } | null;

interface FeedbackState {
  readonly kind: "success" | "error";
  readonly message: string;
}

const FILTER_TABS: readonly StatusFilter[] = [
  "ALL",
  "DRAFT",
  "READY",
  "SYNCING",
  "SYNCED",
  "FAILED",
];

function formatSingleSyncFeedback(outcome: SyncListingOutcome): FeedbackState {
  if (outcome.ok) {
    const details = [
      outcome.wixProductId ? `wixProductId: ${outcome.wixProductId}` : null,
      outcome.catalogVersion ? `catalogVersion: ${outcome.catalogVersion}` : null,
      `retryCount: ${outcome.retryCount}`,
    ]
      .filter((part): part is string => part !== null)
      .join(", ");

    return {
      kind: "success",
      message: `Synced ${outcome.listing.sku} (${outcome.listing.title}) — ${details}.`,
    };
  }

  if (outcome.validationErrors && outcome.validationErrors.length > 0) {
    const summary = outcome.validationErrors
      .map((err: ValidationFieldError) => `${err.field}: ${err.message}`)
      .join("; ");
    return {
      kind: "error",
      message: `Preflight failed for ${outcome.listing.sku}: ${summary}`,
    };
  }

  const httpPart = outcome.httpStatus !== null ? `HTTP ${outcome.httpStatus}` : "no HTTP status";
  return {
    kind: "error",
    message: `Sync failed for ${outcome.listing.sku} (${httpPart}, retryCount: ${outcome.retryCount}): ${outcome.errorMessage ?? "Unknown sync error"}`,
  };
}

function formatBatchSyncFeedback(outcome: BatchSyncOutcome): FeedbackState {
  if (outcome.total === 0) {
    return {
      kind: "success",
      message: "Batch sync completed: 0 READY or FAILED listings needed syncing.",
    };
  }

  if (outcome.failed === 0) {
    return {
      kind: "success",
      message: `Batch sync succeeded: ${outcome.succeeded}/${outcome.total} listings synced to Wix.`,
    };
  }

  const failedSummary = outcome.results
    .filter((result) => !result.ok)
    .map((result) => `${result.listing.sku} (${result.errorMessage ?? "failed"})`)
    .join("; ");

  return {
    kind: "error",
    message: `Batch sync finished with ${outcome.succeeded} succeeded and ${outcome.failed} failed out of ${outcome.total}: ${failedSummary}`,
  };
}

export function DealerPortalWorkspace({
  initialListings,
  initialLoadError = null,
}: DealerPortalWorkspaceProps): ReactElement {
  const [listings, setListings] = useState<readonly ListingWithSyncDetails[]>(initialListings);
  const [loadError, setLoadError] = useState<string | null>(initialLoadError);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(() => new Set());
  const [syncingIds, setSyncingIds] = useState<ReadonlySet<string>>(() => new Set());
  const [isBatchSyncing, setIsBatchSyncing] = useState<boolean>(false);
  const [editorState, setEditorState] = useState<EditorState>(null);
  const [feedback, setFeedback] = useState<FeedbackState | null>(null);

  const kpiCounts = useMemo(() => {
    let ready = 0;
    let synced = 0;
    let failed = 0;

    for (const item of listings) {
      if (item.listing.syncStatus === "READY") ready += 1;
      else if (item.listing.syncStatus === "SYNCED") synced += 1;
      else if (item.listing.syncStatus === "FAILED") failed += 1;
    }

    return {
      total: listings.length,
      ready,
      synced,
      failed,
    };
  }, [listings]);

  const filteredListings = useMemo(() => {
    if (statusFilter === "ALL") {
      return listings;
    }
    return listings.filter((item) => item.listing.syncStatus === statusFilter);
  }, [listings, statusFilter]);

  async function refreshListings(): Promise<void> {
    const response = await fetch("/api/listings", { cache: "no-store" });
    const body = (await response.json().catch(() => null)) as {
      listings?: ListingWithSyncDetails[];
      error?: string;
    } | null;

    if (!response.ok || !body?.listings) {
      throw new Error(body?.error ?? `Failed to refresh listings (HTTP ${response.status})`);
    }

    const nextListings = body.listings;
    setListings(nextListings);
    setLoadError(null);

    const validIds = new Set(nextListings.map((item) => item.listing.id));
    setSelectedIds((prev) => new Set(Array.from(prev).filter((id) => validIds.has(id))));
  }

  function handleToggleSelect(id: string): void {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }

  function handleToggleSelectAll(): void {
    if (filteredListings.length === 0) {
      return;
    }

    const allVisibleSelected = filteredListings.every((item) => selectedIds.has(item.listing.id));
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        for (const item of filteredListings) {
          next.delete(item.listing.id);
        }
      } else {
        for (const item of filteredListings) {
          next.add(item.listing.id);
        }
      }
      return next;
    });
  }

  async function handleSavedListing(savedListing: Listing): Promise<void> {
    const actionLabel = editorState?.mode === "edit" ? "Updated" : "Created";
    setEditorState(null);
    try {
      await refreshListings();
      setFeedback({
        kind: "success",
        message: `${actionLabel} listing ${savedListing.sku} (${savedListing.title}).`,
      });
    } catch (error) {
      setFeedback({
        kind: "error",
        message:
          error instanceof Error
            ? `Saved listing ${savedListing.sku}, but failed to refresh table: ${error.message}`
            : `Saved listing ${savedListing.sku}, but failed to refresh table.`,
      });
    }
  }

  async function handleSyncSingle(listing: Listing): Promise<void> {
    setSyncingIds((prev) => {
      const next = new Set(prev);
      next.add(listing.id);
      return next;
    });

    try {
      const response = await fetch(`/api/listings/${listing.id}/sync`, {
        method: "POST",
      });
      const body = (await response.json().catch(() => null)) as
        (SyncListingOutcome & { error?: string }) | null;

      if (body && "listing" in body && typeof body.ok === "boolean") {
        setFeedback(formatSingleSyncFeedback(body));
      } else {
        setFeedback({
          kind: "error",
          message:
            body?.error ?? `Sync request failed for ${listing.sku} (HTTP ${response.status}).`,
        });
      }

      await refreshListings();
    } catch (error) {
      setFeedback({
        kind: "error",
        message:
          error instanceof Error
            ? `Sync request failed for ${listing.sku}: ${error.message}`
            : `Sync request failed for ${listing.sku}.`,
      });
    } finally {
      setSyncingIds((prev) => {
        const next = new Set(prev);
        next.delete(listing.id);
        return next;
      });
    }
  }

  async function handleBatchSync(explicitIds?: readonly string[]): Promise<void> {
    const targetIds = explicitIds ? [...explicitIds] : undefined;
    setIsBatchSyncing(true);

    if (targetIds && targetIds.length > 0) {
      setSyncingIds((prev) => {
        const next = new Set(prev);
        for (const id of targetIds) next.add(id);
        return next;
      });
    }

    try {
      const response = await fetch("/api/listings/sync", {
        method: "POST",
        headers: {
          "content-type": "application/json",
        },
        body: JSON.stringify(targetIds && targetIds.length > 0 ? { listingIds: targetIds } : {}),
      });

      const body = (await response.json().catch(() => null)) as
        (BatchSyncOutcome & { error?: string }) | null;

      if (!response.ok || !body || !Array.isArray(body.results)) {
        setFeedback({
          kind: "error",
          message: body?.error ?? `Batch sync failed (HTTP ${response.status}).`,
        });
      } else {
        setFeedback(formatBatchSyncFeedback(body));
        if (targetIds && targetIds.length > 0) {
          setSelectedIds((prev) => {
            const next = new Set(prev);
            for (const id of targetIds) next.delete(id);
            return next;
          });
        }
      }

      await refreshListings();
    } catch (error) {
      setFeedback({
        kind: "error",
        message:
          error instanceof Error ? `Batch sync failed: ${error.message}` : "Batch sync failed.",
      });
    } finally {
      setIsBatchSyncing(false);
      if (targetIds && targetIds.length > 0) {
        setSyncingIds((prev) => {
          const next = new Set(prev);
          for (const id of targetIds) next.delete(id);
          return next;
        });
      }
    }
  }

  return (
    <div className="dp-workspace">
      {loadError ? (
        <div className="dp-banner dp-banner-error" role="alert" data-testid="load-error-banner">
          <span>Unable to load listings from database: {loadError}</span>
        </div>
      ) : null}

      <section className="dp-kpi-grid" aria-label="Catalog sync summary">
        <div className="dp-kpi-card" data-testid="kpi-total">
          <p className="dp-kpi-label">Total</p>
          <p className="dp-kpi-value">{kpiCounts.total}</p>
        </div>
        <div className="dp-kpi-card" data-testid="kpi-ready">
          <p className="dp-kpi-label">Ready</p>
          <p className="dp-kpi-value">{kpiCounts.ready}</p>
        </div>
        <div className="dp-kpi-card" data-testid="kpi-synced">
          <p className="dp-kpi-label">Synced</p>
          <p className="dp-kpi-value">{kpiCounts.synced}</p>
        </div>
        <div className="dp-kpi-card" data-testid="kpi-failed">
          <p className="dp-kpi-label">Failed</p>
          <p className="dp-kpi-value">{kpiCounts.failed}</p>
        </div>
      </section>

      <section className="dp-card dp-toolbar" aria-label="Listing actions and status filters">
        <div className="dp-toolbar-top">
          <div className="dp-actions-group">
            <button
              type="button"
              className="dp-btn dp-btn-primary"
              data-testid="new-listing-button"
              onClick={() => setEditorState({ mode: "create" })}
            >
              New Listing
            </button>
            <button
              type="button"
              className="dp-btn dp-btn-forest"
              data-testid="batch-sync-button"
              disabled={isBatchSyncing || syncingIds.size > 0}
              onClick={() => void handleBatchSync()}
            >
              {isBatchSyncing ? "Syncing..." : "Sync Ready & Failed"}
            </button>
            <button
              type="button"
              className="dp-btn dp-btn-slate"
              data-testid="sync-selected-button"
              disabled={selectedIds.size === 0 || isBatchSyncing || syncingIds.size > 0}
              onClick={() => void handleBatchSync(Array.from(selectedIds))}
            >
              Sync Selected ({selectedIds.size})
            </button>
          </div>
        </div>

        <div className="dp-filter-tabs" role="group" aria-label="Filter listings by sync status">
          {FILTER_TABS.map((status) => {
            const isActive = statusFilter === status;
            return (
              <button
                key={status}
                type="button"
                className={`dp-tab ${isActive ? "dp-tab-active" : ""}`}
                aria-pressed={isActive}
                data-testid={`filter-tab-${status}`}
                onClick={() => setStatusFilter(status)}
              >
                {status}
              </button>
            );
          })}
        </div>
      </section>

      {feedback ? (
        <div
          className={`dp-banner ${
            feedback.kind === "success" ? "dp-banner-success" : "dp-banner-error"
          }`}
          role={feedback.kind === "success" ? "status" : "alert"}
          aria-live={feedback.kind === "success" ? "polite" : "assertive"}
          data-testid="sync-feedback"
        >
          <span>{feedback.message}</span>
          <button type="button" className="dp-banner-dismiss" onClick={() => setFeedback(null)}>
            Dismiss
          </button>
        </div>
      ) : null}

      {editorState ? (
        <ListingEditor
          key={editorState.mode === "edit" ? editorState.listing.id : "create"}
          mode={editorState.mode}
          initialListing={editorState.mode === "edit" ? editorState.listing : null}
          onSaved={handleSavedListing}
          onCancel={() => setEditorState(null)}
        />
      ) : null}

      <ListingTable
        listings={filteredListings}
        selectedIds={selectedIds}
        syncingIds={syncingIds}
        onToggleSelect={handleToggleSelect}
        onToggleSelectAll={handleToggleSelectAll}
        onEdit={(listing) => setEditorState({ mode: "edit", listing })}
        onSync={(listing) => void handleSyncSingle(listing)}
      />
    </div>
  );
}
