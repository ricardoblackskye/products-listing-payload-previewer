import type { SyncStatus } from "@salvage/types";

export class DuplicateSkuError extends Error {
  readonly sku: string;

  constructor(sku: string) {
    super(`A listing with SKU "${sku}" already exists.`);
    this.name = "DuplicateSkuError";
    this.sku = sku;
  }
}

export class ListingNotFoundError extends Error {
  readonly listingId: string;

  constructor(listingId: string) {
    super(`Listing "${listingId}" was not found.`);
    this.name = "ListingNotFoundError";
    this.listingId = listingId;
  }
}

export class InvalidSyncStateTransitionError extends Error {
  readonly from: SyncStatus;
  readonly to: SyncStatus;

  constructor(from: SyncStatus, to: SyncStatus) {
    super(`Invalid sync status transition: ${from} -> ${to}`);
    this.name = "InvalidSyncStateTransitionError";
    this.from = from;
    this.to = to;
  }
}

function getPgErrorCode(
  error: unknown,
  visited: Set<object> = new Set(),
  depth = 0,
): string | undefined {
  if (typeof error !== "object" || error === null || depth > 8 || visited.has(error)) {
    return undefined;
  }

  visited.add(error);

  if ("code" in error && typeof error.code === "string") {
    return error.code;
  }

  if ("cause" in error) {
    return getPgErrorCode(error.cause, visited, depth + 1);
  }

  return undefined;
}

export function isPgUniqueViolation(error: unknown): boolean {
  return getPgErrorCode(error) === "23505";
}
