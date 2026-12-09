# 0006 — Rigorous ADR governance and automated architectural drift guard

- **Date:** 2026-12-09
- **Status:** Accepted

## Context

Architecture documentation routinely decays when decisions live only in issue threads or ad-hoc markdown notes that are never verified against code. Preparing the repository for autonomous agent execution and future auto-documentation requires both a strict, machine-parseable ADR format under `docs/adr/` and an automated drift guard that fails CI whenever ADR metadata drifts out of sync or code violates an `Accepted` architectural invariant.

## Decision

Maintain all Architecture Decision Records in `docs/adr/` using sequential 4-digit filenames (`NNNN-kebab-case-slug.md`), the exact heading/metadata/section structure defined in `docs/adr/0000-template.md`, and a synchronized index in `docs/adr/README.md`. Enforce governance automatically through `scripts/lib/adr-drift.mjs` and `scripts/check-adr-drift.mjs` (`pnpm run check:adr`), executed in both `scripts/__tests__/adr-drift.test.ts` and `.github/workflows/ci.yml`. The drift guard validates two layers:

1. Structural and index integrity: sequential numbering, em-dash heading format, valid ISO calendar dates, allowed statuses (`Accepted`, `Proposed`, `Deprecated`, `Superseded by NNNN` with target existence check), non-empty `Context`/`Decision`/`Consequences` sections, and exact bidirectional sync with `docs/adr/README.md`.
2. Code-to-ADR invariants: live checks verifying workspace topology (`ADR-0001`), pinned PostgreSQL and offline Vitest setup (`ADR-0002`), SHA-256 `actions/checkout@v7` + MegaLinter v10 ESLint 9 config (`ADR-0003`), downstream `@salvage/types` contract coupling (`ADR-0004`), Wix V1/V3 DTO exports (`ADR-0005`), and CI enforcement of `pnpm run check:adr` (`ADR-0006`).

Expose `detectArchitecturalChangesRequiringAdrReview` in `scripts/lib/adr-drift.mjs` to support future PR auto-documentation workflows that flag changes to high-impact architectural files without an accompanying ADR update.

## Consequences

- Architectural decisions stay truthful and machine-parseable: changing a guarded invariant in code without updating or superseding its ADR fails CI immediately with the violated ADR ID.
- Adding a new architectural pattern (such as ORM selection in Issue #6 or Next.js app conventions in Issues #10–#11) requires adding a sequential ADR file, updating `docs/adr/README.md`, and optionally adding a corresponding invariant check in `scripts/lib/adr-drift.mjs`.
- Historical ADRs remain immutable records; reversing a decision creates a new numbered ADR and updates the prior ADR's status to `Superseded by NNNN`.
