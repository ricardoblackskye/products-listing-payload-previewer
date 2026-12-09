# 0004 — @salvage/types Zod v4 schemas as the single source of truth

- **Date:** 2026-12-09
- **Status:** Accepted

## Context

Antique dealer listings flow across PostgreSQL persistence (`packages/db`), Wix API adapters (`packages/wix-client`, `packages/wix-mock`), shared UI components (`packages/ui`), the dealer staging portal (`apps/dealer-portal`), and the public storefront (`apps/storefront`). Duplicating TypeScript interfaces or validation logic across workspaces invites silent schema drift where field renames, enum mismatches, or looser UI checks pass locally and break downstream integrations.

## Decision

Establish `@salvage/types` (`packages/types`) using Zod v4 as the sole canonical source of truth for domain schemas, inferred TypeScript types, and validation helpers. Separate `ListingSchema` (canonical storage for staged drafts including `DRAFT`, `READY`, `SYNCING`, `SYNCED`, and `FAILED` states) from `WixSyncReadyListingSchema` (stricter publishing requirements enforcing minimum title/description lengths and at least one HTTP/HTTPS media URL). Derive `CreateListingInputSchema` (with creation defaults) and `UpdateListingInputSchema` (`ListingInputBaseSchema.partial()`, without default wrappers) independently so partial patch updates never overwrite omitted fields with defaults. Export `parseListing`, `safeParseListing`, and `validateForWixSync` returning structured `ValidationFieldError` objects (`{ field, message, code }`) directly consumable by `<ValidationAlertList />` in `packages/ui`. Require every downstream workspace (`packages/db`, `packages/wix-mock`, `packages/wix-client`, `packages/ui`, `apps/storefront`, `apps/dealer-portal`) to depend on `"@salvage/types": "workspace:*"` and import domain contracts directly from `@salvage/types`.

## Consequences

- Modifying any canonical field or enum in `packages/types` immediately surfaces compile-time errors across dependent packages via `pnpm run typecheck` and `pnpm run build`.
- Staging incomplete dealer drafts remains ergonomic while Wix publishing rules stay centrally enforced with field-level UI diagnostics.
- Downstream packages must avoid duplicating local copies of listing, sync-status, or Wix DTO types and instead compose `Pick`/`Omit` projections from `@salvage/types`.
