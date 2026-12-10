import { render, screen } from "@testing-library/react";
import type { SyncStatus } from "@salvage/types";
import { describe, expect, it } from "vitest";
import { SyncStatusBadge } from "./SyncStatusBadge.js";

describe("<SyncStatusBadge />", () => {
  it.each<{ status: SyncStatus; label: string }>([
    { status: "DRAFT", label: "Draft" },
    { status: "READY", label: "Ready to Sync" },
    { status: "SYNCING", label: "Syncing" },
    { status: "SYNCED", label: "Synced" },
    { status: "FAILED", label: "Sync Failed" },
  ])("renders status $status with role='status' and label '$label'", ({ status, label }) => {
    render(<SyncStatusBadge status={status} lastSyncedAt={null} />);

    const badge = screen.getByRole("status");
    expect(badge).toHaveAttribute("data-status", status);
    expect(screen.getByTestId("sync-status-label")).toHaveTextContent(label);
  });

  it("renders a <time> element with dateTime and deterministic UTC text when lastSyncedAt is ISO-8601", () => {
    const isoTimestamp = "2026-12-10T14:30:00.000Z";
    const { container } = render(<SyncStatusBadge status="SYNCED" lastSyncedAt={isoTimestamp} />);

    const timeEl = container.querySelector("time");
    expect(timeEl).not.toBeNull();
    expect(timeEl).toHaveAttribute("dateTime", isoTimestamp);
    expect(timeEl).toHaveTextContent("Dec 10, 2026");
    expect(timeEl).toHaveTextContent("UTC");
  });

  it("renders 'Not synced yet' and no <time> element when lastSyncedAt is null", () => {
    const { container } = render(<SyncStatusBadge status="DRAFT" lastSyncedAt={null} />);

    expect(container.querySelector("time")).toBeNull();
    expect(screen.getByTestId("sync-status-timestamp")).toHaveTextContent("Not synced yet");
  });

  it("renders a non-ISO string fallback gracefully without 'Invalid Date'", () => {
    const { container } = render(<SyncStatusBadge status="READY" lastSyncedAt="manual-sync" />);

    const timeEl = container.querySelector("time");
    expect(timeEl).not.toBeNull();
    expect(timeEl).toHaveAttribute("dateTime", "manual-sync");
    expect(timeEl).toHaveTextContent("manual-sync");
    expect(screen.getByRole("status")).not.toHaveTextContent("Invalid Date");
  });

  it("forwards custom className onto the status container", () => {
    render(<SyncStatusBadge status="SYNCING" lastSyncedAt={null} className="custom-status-pill" />);

    const badge = screen.getByRole("status");
    expect(badge).toHaveClass("salvage-sync-status-badge", "custom-status-pill");
  });
});
