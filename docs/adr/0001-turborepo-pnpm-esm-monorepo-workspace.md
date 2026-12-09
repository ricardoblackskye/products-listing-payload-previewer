# 0001 — Turborepo + pnpm ESM workspace topology with strict TypeScript

- **Date:** 2026-12-09
- **Status:** Accepted

## Context

The Salvage Hub Storefront and Wix Ingestion platform combines two Next.js applications (`apps/storefront`, `apps/dealer-portal`) with five shared libraries (`packages/types`, `packages/db`, `packages/wix-client`, `packages/ui`, `packages/wix-mock`). The repository also serves as a benchmark for autonomous agent workflows where workspace dependency graphs, shared contracts, builds, and tests must resolve deterministically from a single root command without version drift or cross-package hoisting bugs.

## Decision

Standardize the repository as a `pnpm` workspace (`pnpm-workspace.yaml` covering `apps/*` and `packages/*`) orchestrated by Turborepo v2 (`turbo.json`) with `^build` topological task ordering across `build`, `lint`, `typecheck`, and `test`. Pin `"packageManager": "pnpm@12.28.0"` in root `package.json`, enforce ESM (`"type": "module"`) across the root and every workspace package, and share a strict TypeScript base (`tsconfig.base.json` with `"strict": true`, `"noUncheckedIndexedAccess": true`, `"isolatedModules": true`, and `"moduleResolution": "Bundler"`). Each workspace maintains dual `tsconfig.json` (typechecking source and tests) and `tsconfig.build.json` (emitting clean `dist/` without test files), alongside Vitest 4 workspace projects registered in root `vitest.config.ts`.

## Consequences

- Changes to shared packages automatically trigger ordered downstream builds, typechecks, and tests through Turborepo caching and strict `workspace:*` resolution.
- Every package and root script uses ESM with explicit `.js` relative import extensions for compiled outputs, eliminating CommonJS/ESM interop ambiguity on Node 20+.
- Contributors and CI must invoke the pinned `pnpm` version via Corepack or `pnpm/action-setup@v4`; unconfigured local shims (such as inactive `nvm` shims) cannot shadow the workspace package manager.
