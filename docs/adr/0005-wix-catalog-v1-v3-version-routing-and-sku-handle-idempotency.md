# 0005 — Wix Catalog V1/V3 version-routed sync with deterministic SKU-to-handle idempotency

- **Date:** 2026-12-09
- **Status:** Accepted

## Context

Wix Stores sites run either Catalog V1 or Catalog V3; sending V3 requests to a V1 site returns HTTP `403`, creating products without inventory leaves published antiques out of stock, and naive retries after transient `429 Too Many Requests` or `5xx` responses risk creating duplicate catalog entries. Both `packages/wix-client` and offline `packages/wix-mock` must agree on identical request/response contracts before implementation begins.

## Decision

Model Wix Catalog Versioning (`WixCatalogVersionResponseSchema`: `V1_CATALOG` vs `V3_CATALOG`), normalized catalog modes (`WixCatalogModeSchema`: `V1` | `V3`), Catalog V1 product and inventory DTOs, Catalog V3 paired `Create Product With Inventory` DTOs (`WixV3CreateProductWithInventoryRequestSchema`), and persistent `SyncEventSchema` audit logs (`catalogVersion`, `status`, `httpStatus`, `retryCount`, `errorMessage`) centrally in `packages/types/src/wix.ts`. Normalize dealer SKUs deterministically into lowercase kebab-case Wix V3 handles via `skuToWixHandle` (enforcing `WixV3HandleSchema`, max 100 chars, no trailing hyphen after truncation) so re-syncing an existing SKU updates the existing product idempotently rather than creating duplicates. Enforce positive price validation consistently on both V1 numeric prices and V3 decimal-string prices.

## Consequences

- `packages/wix-client` can detect site catalog version dynamically and route payloads cleanly to V1 or V3 endpoints without `403` mismatches.
- Re-running syncs after `429` throttling or operator retries is idempotent by SKU-derived handle and guarantees paired inventory records on publish.
- Dealer SKUs must contain at least one alphanumeric character so `skuToWixHandle` produces a non-empty valid handle; SKUs failing normalization are rejected during `validateForWixSync`.
