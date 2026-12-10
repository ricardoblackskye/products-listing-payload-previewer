# 0008 — React 19 shared UI component library with Vitest jsdom and RTL

- **Date:** 2026-12-10
- **Status:** Accepted

## Context

Issue #9 introduces shared domain UI components (`ListingCard`, `SyncStatusBadge`, `ValidationAlertList`, and supporting helpers) inside `packages/ui` (`@salvage/ui`) for consumption by both Next.js applications (`apps/storefront` and `apps/dealer-portal`). Prior to this change, `packages/ui` only contained TypeScript prop interfaces without JSX compilation, React peer declarations, or DOM component testing support.

## Decision

Configure `@salvage/ui` as a React 19 pure functional component library using `"jsx": "react-jsx"` and `["ES2022", "DOM", "DOM.Iterable"]` in `packages/ui/tsconfig.json`. Declare `"react": "^19.0.0"` in `peerDependencies` (while pinning `react`, `react-dom`, and `@types/react*` in `devDependencies` for standalone package builds and tests) so downstream Next.js applications (`apps/dealer-portal` and `apps/storefront`) share a single React instance. Author all exported components as React Server Component (RSC)-compatible pure functional components with zero runtime CSS-in-JS dependencies and composable `className` props. Configure `packages/ui/vitest.config.ts` with `environment: "jsdom"`, `@testing-library/react`, and `@testing-library/jest-dom` (`packages/ui/src/test-setup.ts`) alongside the repository loopback guard (`../../scripts/vitest.setup.mjs` per ADR-0002).

## Consequences

- Downstream apps consume compiled ESM React components directly from `@salvage/ui` without duplicate React copies or client-only CSS-in-JS runtime overhead.
- Components remain directly renderable inside both React Server Components and Client Components, with styling customizable via Tailwind/CSS classes passed through `className`.
- Component unit tests execute hermetically in Vitest `jsdom` with React Testing Library and `jest-dom` matchers while preserving ADR-0002 offline loopback enforcement.
- Type-checked builds (`tsconfig.build.json`) exclude test files and `src/test-setup.ts` from emitted `dist/` artifacts.
