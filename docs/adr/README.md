# Architecture Decision Records (ADRs)

This directory captures durable architectural decisions for the Salvage Hub Storefront & Wix Ingestion monorepo. Every decision is version-controlled alongside the codebase and verified by the automated ADR drift guard (`pnpm run check:adr`).

## Required Format

Copy [0000-template.md](./0000-template.md) when proposing a new ADR. Every numbered ADR (`NNNN-kebab-case-slug.md`) must include:

- Heading line 1: `# NNNN — <Title>` (4-digit zero-padded ID matching the filename prefix, separated by an em-dash `—`)
- Metadata bullets: `- **Date:** YYYY-MM-DD` and `- **Status:** Accepted | Proposed | Deprecated | Superseded by NNNN`
- Sections in exact order: `## Context`, `## Decision`, `## Consequences`

## Drift Guard

Run `pnpm run check:adr` locally (also enforced in `.github/workflows/ci.yml` and `pnpm run test`) to verify:

1. Sequential numbering with zero gaps or duplicate IDs.
2. Exact format, valid ISO dates, valid status values, and valid `Superseded by NNNN` references.
3. Synchronization between numbered ADR files and the index table below.
4. Live codebase invariants tied to each `Accepted` ADR (`ADR-0001` through `ADR-0010`).

## Decision Index

| ID                                                                             | Title                                                                              | Date       | Status   |
| ------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------- | ---------- | -------- |
| [0001](./0001-turborepo-pnpm-esm-monorepo-workspace.md)                        | Turborepo + pnpm ESM workspace topology with strict TypeScript                     | 2026-12-09 | Accepted |
| [0002](./0002-offline-first-sandbox-and-env-injected-infra.md)                 | Offline-first sandbox testing and env-injected local PostgreSQL                    | 2026-12-09 | Accepted |
| [0003](./0003-ci-megalinter-and-sha256-git-compatibility.md)                   | Split GitHub Actions CI + MegaLinter v10 pipeline with SHA-256 Git support         | 2026-12-09 | Accepted |
| [0004](./0004-shared-zod-v4-domain-contracts-as-single-source-of-truth.md)     | @salvage/types Zod v4 schemas as the single source of truth                        | 2026-12-09 | Accepted |
| [0005](./0005-wix-catalog-v1-v3-version-routing-and-sku-handle-idempotency.md) | Wix Catalog V1/V3 version-routed sync with deterministic SKU-to-handle idempotency | 2026-12-09 | Accepted |
| [0006](./0006-adr-governance-and-automated-drift-guard.md)                     | Rigorous ADR governance and automated architectural drift guard                    | 2026-12-09 | Accepted |
| [0007](./0007-drizzle-orm-and-postgres-persistence-layer.md)                   | Drizzle ORM + pg persistence layer with versioned SQL migrations                   | 2026-12-10 | Accepted |
| [0008](./0008-react-19-shared-ui-library-and-rtl-testing.md)                   | React 19 shared UI component library with Vitest jsdom and RTL                     | 2026-12-10 | Accepted |
| [0009](./0009-nextjs-app-router-dealer-portal-and-sync-orchestration.md)       | Next.js 15 App Router apps with server-side Wix sync orchestration                 | 2026-12-10 | Accepted |
| [0010](./0010-supabase-tls-rls-and-live-wix-rest-wire-format.md)               | Remote Supabase TLS/RLS and live Wix Stores REST wire-format alignment             | 2026-12-11 | Accepted |
