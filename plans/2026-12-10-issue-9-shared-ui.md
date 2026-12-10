# Issue #9 — Shared UI Components (`packages/ui`) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Configure React 19 + TypeScript JSX compilation and Vitest + React Testing Library (`jsdom`) testing in `packages/ui`, build reusable typed `<ListingCard />`, `<SyncStatusBadge />`, and `<ValidationAlertList />` components driven by `@salvage/types`, record ADR-0008 with drift guard enforcement, and verify clean compatibility across the entire monorepo including `apps/storefront` and `apps/dealer-portal`.

**Architecture:** Author pure, framework-agnostic, React Server Component–compatible functional components (`jsx: "react-jsx"`, zero client-only hooks or CSS-in-JS runtime dependencies) with semantic HTML, ARIA roles, `data-*` testing hooks, sensible default styles, and composable `className` props so both Next.js App Router apps (Issues #10 and #11) can render and restyle them cleanly. Declare `react` as a `peerDependency` (preventing duplicate React instances in consuming Next.js apps) and install React 19, `react-dom`, `@types/react`, `@testing-library/react`, `@testing-library/jest-dom`, and `jsdom` in `packages/ui` `devDependencies`. Document this frontend foundation in ADR-0008 and extend `scripts/lib/adr-drift.mjs` to guard it.

**Tech Stack:** React 19, TypeScript 5.9 (`jsx: "react-jsx"`, `strict`, `noUncheckedIndexedAccess`), `@salvage/types`, Vitest 4 (`jsdom`), `@testing-library/react`, `@testing-library/jest-dom`, ESLint 9, Prettier.

---

## Scope & Guardrails

- **In Scope:**
  - `packages/ui/package.json` + `pnpm-lock.yaml` (React 19 peer/dev deps + RTL + jsdom)
  - `packages/ui/tsconfig.json`, `packages/ui/tsconfig.build.json`, `packages/ui/vitest.config.ts`, `packages/ui/src/test-setup.ts`
  - `packages/ui/src/formatters.ts`
  - `packages/ui/src/ListingCard.tsx` + `packages/ui/src/ListingCard.test.tsx`
  - `packages/ui/src/SyncStatusBadge.tsx` + `packages/ui/src/SyncStatusBadge.test.tsx`
  - `packages/ui/src/ValidationAlertList.tsx` + `packages/ui/src/ValidationAlertList.test.tsx`
  - `packages/ui/src/index.ts` (preserving `UI_PACKAGE_INFO` and existing prop interface shapes)
  - `docs/adr/0008-react-19-shared-ui-library-and-rtl-testing.md`, `docs/adr/README.md`, `scripts/lib/adr-drift.mjs`, `scripts/__tests__/adr-drift.test.ts`
- **Out of Scope:**
  - Next.js app scaffolding in `apps/dealer-portal` (Issue #10) or `apps/storefront` (Issue #11)
  - External CSS frameworks / Tailwind setup (deferred to Next.js apps)
  - Changes to `README.md` (preserve unstaged local user edit)
- **ADR Compliance:**
  - Adds **ADR-0008** (`0008-react-19-shared-ui-library-and-rtl-testing.md`) with automated `[ADR-0008]` drift guard checks in `scripts/lib/adr-drift.mjs`.
  - Keeps `packages/ui/vitest.config.ts` wired to `../../scripts/vitest.setup.mjs` (ADR-0002) and `packages/ui/src/index.ts` importing `@salvage/types` (ADR-0004).

---

## File Map

| File                                                                | Responsibility                                                                    |
| ------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `packages/ui/package.json`                                          | Declare `react` peerDependency and React 19 / RTL / `jsdom` devDependencies       |
| `packages/ui/tsconfig.json`                                         | Enable `jsx: "react-jsx"`, DOM libs, and `.tsx` include                           |
| `packages/ui/tsconfig.build.json`                                   | Exclude `*.test.ts`, `*.test.tsx`, `*.spec.ts`, `*.spec.tsx`, and `test-setup.ts` |
| `packages/ui/vitest.config.ts`                                      | Configure `jsdom` environment, `.test.tsx` include, and setup files               |
| `packages/ui/src/test-setup.ts`                                     | Register `@testing-library/jest-dom/vitest` matchers and RTL `cleanup`            |
| `packages/ui/src/formatters.ts`                                     | Currency, dimension, condition grade, sync status, and UTC timestamp formatters   |
| `packages/ui/src/ListingCard.tsx`                                   | `<ListingCard />` antique listing preview card component                          |
| `packages/ui/src/SyncStatusBadge.tsx`                               | `<SyncStatusBadge />` sync state pill and last-synced timestamp component         |
| `packages/ui/src/ValidationAlertList.tsx`                           | `<ValidationAlertList />` accessible field-level validation error alert list      |
| `packages/ui/src/index.ts`                                          | Public exports preserving `UI_PACKAGE_INFO` and `@salvage/types` contract imports |
| `packages/ui/src/ListingCard.test.tsx`                              | RTL tests for listing fields, condition grades, empty media fallback, and slots   |
| `packages/ui/src/SyncStatusBadge.test.tsx`                          | RTL tests for all 5 `SyncStatus` variants and timestamp / null-timestamp states   |
| `packages/ui/src/ValidationAlertList.test.tsx`                      | RTL tests for empty-state null render, alert roles, and `validateForWixSync` errs |
| `docs/adr/0008-react-19-shared-ui-library-and-rtl-testing.md`       | ADR documenting React 19 shared UI package, RSC compatibility, and RTL testing    |
| `docs/adr/README.md`                                                | Register ADR-0008 in Decision Index                                               |
| `scripts/lib/adr-drift.mjs` & `scripts/__tests__/adr-drift.test.ts` | Enforce `[ADR-0008]` invariants in automated drift guard                          |

---

## Task 1: React 19 + TypeScript JSX + Vitest RTL Setup & ADR-0008

**Files:**

- Modify: `packages/ui/package.json`
- Modify: `pnpm-lock.yaml` (via `pnpm install`)
- Modify: `packages/ui/tsconfig.json`
- Modify: `packages/ui/tsconfig.build.json`
- Modify: `packages/ui/vitest.config.ts`
- Create: `packages/ui/src/test-setup.ts`
- Create: `docs/adr/0008-react-19-shared-ui-library-and-rtl-testing.md`
- Modify: `docs/adr/README.md`
- Modify: `scripts/lib/adr-drift.mjs`
- Modify: `scripts/__tests__/adr-drift.test.ts`

### Specification

1. **`packages/ui/package.json`:**
   - Keep `"dependencies": { "@salvage/types": "workspace:*" }`.
   - Add `"peerDependencies": { "react": "^19.0.0" }`.
   - Add `"devDependencies"`:

     ```json
     {
       "@testing-library/jest-dom": "^6.6.3",
       "@testing-library/react": "^16.3.0",
       "@types/react": "^19.1.0",
       "@types/react-dom": "^19.1.0",
       "jsdom": "^26.1.0",
       "react": "^19.1.0",
       "react-dom": "^19.1.0"
     }
     ```

   - Run `pnpm install` (updating `pnpm-lock.yaml`) and verify `pnpm install --frozen-lockfile` exits `0`.

2. **TypeScript & Vitest Configuration:**
   - `packages/ui/tsconfig.json`:
     - Set `"jsx": "react-jsx"`, `"lib": ["ES2022", "DOM", "DOM.Iterable"]`, and `"include": ["src/**/*.ts", "src/**/*.tsx"]`.
   - `packages/ui/tsconfig.build.json`:
     - Exclude `["src/**/*.test.ts", "src/**/*.test.tsx", "src/**/*.spec.ts", "src/**/*.spec.tsx", "src/test-setup.ts"]`.
   - `packages/ui/src/test-setup.ts`:
     - Import `"@testing-library/jest-dom/vitest"`, `cleanup` from `"@testing-library/react"`, and `afterEach` from `"vitest"`; register `afterEach(() => { cleanup(); });`.
   - `packages/ui/vitest.config.ts`:
     - Set `environment: "jsdom"`, `include: ["src/**/*.test.ts", "src/**/*.test.tsx"]`, and `setupFiles: ["../../scripts/vitest.setup.mjs", "./src/test-setup.ts"]`.

3. **ADR-0008 & Drift Guard:**
   - Create `docs/adr/0008-react-19-shared-ui-library-and-rtl-testing.md` following `docs/adr/0000-template.md` (`# 0008 — React 19 shared UI component library with Vitest jsdom and RTL`, Date `2026-12-10`, Status `Accepted`, sections `Context`, `Decision`, `Consequences`).
   - Add row `0008` to `docs/adr/README.md` and update line 20 (`ADR-0001` through `ADR-0008`).
   - Add `[ADR-0008]` invariant check in `scripts/lib/adr-drift.mjs` verifying:
     - `packages/ui/package.json` declares `peerDependencies.react`.
     - `packages/ui/tsconfig.json` sets `compilerOptions.jsx === "react-jsx"`.
     - `packages/ui/vitest.config.ts` sets `jsdom` environment.
   - Update `scripts/__tests__/adr-drift.test.ts` assertions (`adrCount >= 8`, `checksRun === 8`).

### Verification Steps

- [ ] Format all modified/created Task 1 files with Prettier.
- [ ] Run `pnpm install --frozen-lockfile`, `pnpm run check:adr`, `pnpm --filter @salvage/ui build`, `typecheck`, `lint`, `test`, and `pnpm run test:infra`.
- [ ] Commit Task 1 files (`chore(ui): configure React 19 JSX, Vitest jsdom/RTL, and ADR-0008 (#9)`).

---

## Task 2: Formatting Helpers & Shared React Components

**Files:**

- Create: `packages/ui/src/formatters.ts`
- Create: `packages/ui/src/ListingCard.tsx`
- Create: `packages/ui/src/SyncStatusBadge.tsx`
- Create: `packages/ui/src/ValidationAlertList.tsx`
- Modify: `packages/ui/src/index.ts`

### Specification

1. **`packages/ui/src/formatters.ts`:**
   - `export const CONDITION_GRADE_LABELS: Readonly<Record<ConditionGrade, string>>`:
     - `EXCELLENT: "Excellent"`, `VERY_GOOD: "Very Good"`, `GOOD: "Good"`, `FAIR: "Fair"`, `RESTORATION_REQUIRED: "Restoration Required"`.
   - `export const SYNC_STATUS_LABELS: Readonly<Record<SyncStatus, string>>`:
     - `DRAFT: "Draft"`, `READY: "Ready to Sync"`, `SYNCING: "Syncing"`, `SYNCED: "Synced"`, `FAILED: "Sync Failed"`.
   - `export function formatPrice(price: number, currency: string, locale = "en-US"): string`:
     - Uses `new Intl.NumberFormat(locale, { style: "currency", currency }).format(price)` with a safe fallback `${currency} ${price.toFixed(2)}`.
   - `export function formatDimensions(dimensions: Dimensions): string`:
     - Formats `${dimensions.width} × ${dimensions.height} × ${dimensions.depth} ${dimensions.unit}` and appends ` · ${dimensions.weightKg} kg` when `dimensions.weightKg !== undefined`.
   - `export function formatSyncTimestamp(lastSyncedAt: string | null): string | null`:
     - Returns `null` when `lastSyncedAt` is null or whitespace.
     - Parses ISO date via `new Date(lastSyncedAt)`; if `Number.isNaN(parsed.getTime())`, returns `lastSyncedAt.trim()`.
     - Otherwise formats deterministically in UTC via `Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" })` + `" UTC"`.

2. **`packages/ui/src/ListingCard.tsx`:**
   - `export interface ListingCardProps`:
     - `readonly listing: Pick<Listing, "sku" | "title" | "price" | "currency" | "periodEra" | "dimensions" | "conditionGrade" | "mediaUrls">;`
     - `readonly className?: string;`
     - `readonly footer?: ReactNode;`
   - `export function ListingCard({ listing, className, footer }: ListingCardProps): ReactElement`:
     - Pure RSC-compatible component rendering `<article data-testid="listing-card" data-sku={listing.sku} data-condition={listing.conditionGrade} className={...}>`.
     - Displays primary image (`listing.mediaUrls[0]`) as `<img src={primaryImageUrl} alt={listing.title} loading="lazy" />`, or a semantic fallback `<div role="img" aria-label="No image available">` when `mediaUrls` is empty.
     - Displays condition badge (`data-testid="condition-badge"`) with `CONDITION_GRADE_LABELS[listing.conditionGrade]`.
     - Displays antique title (`<h3>`), formatted price (`data-testid="listing-price"`), SKU (`data-testid="listing-sku"`), period/era (`data-testid="listing-era"`), and formatted dimensions (`data-testid="listing-dimensions"`).
     - Renders optional `footer` container when `footer !== undefined && footer !== null`.

3. **`packages/ui/src/SyncStatusBadge.tsx`:**
   - `export interface SyncStatusBadgeProps`:
     - `readonly status: SyncStatus;`
     - `readonly lastSyncedAt: Listing["lastSyncedAt"];`
     - `readonly className?: string;`
   - `export function SyncStatusBadge({ status, lastSyncedAt, className }: SyncStatusBadgeProps): ReactElement`:
     - Renders `<div data-testid="sync-status-badge" data-status={status} role="status" aria-live="polite" className={...}>`.
     - Displays styled status pill (`data-testid="sync-status-label"`) with distinct semantic tones for `DRAFT`, `READY`, `SYNCING`, `SYNCED`, `FAILED` and text `SYNC_STATUS_LABELS[status]`.
     - Displays timestamp: if `formatSyncTimestamp(lastSyncedAt)` is non-null, renders `Last synced ` + `<time dateTime={lastSyncedAt}>{formatted}</time>`; otherwise renders `"Not synced yet"`.

4. **`packages/ui/src/ValidationAlertList.tsx`:**
   - `export interface ValidationAlertListProps`:
     - `readonly errors: readonly ValidationFieldError[];`
     - `readonly title?: string;`
     - `readonly className?: string;`
   - `export function ValidationAlertList({ errors, title, className }: ValidationAlertListProps): ReactElement | null`:
     - Returns `null` when `errors.length === 0`.
     - Renders `<div role="alert" data-testid="validation-alert-list" className={...}>` with heading (`title ?? "Validation issues"`), count summary, and `<ul>` where each `<li>` displays `error.field`, `error.message`, and `error.code`.

5. **`packages/ui/src/index.ts`:**
   - Preserve `@salvage/types` import and `UI_PACKAGE_INFO`.
   - Re-export `./formatters.js`, `./ListingCard.js`, `./SyncStatusBadge.js`, and `./ValidationAlertList.js`.

### Verification Steps

- [ ] Format all 5 Task 2 files with Prettier.
- [ ] Run `pnpm --filter @salvage/ui build`, `typecheck`, `lint`, `test` AND `pnpm --filter @salvage/storefront typecheck`, `pnpm --filter @salvage/dealer-portal typecheck`, `pnpm run check:adr`.
- [ ] Commit Task 2 files (`feat(ui): implement ListingCard, SyncStatusBadge, and ValidationAlertList (#9)`).

---

## Task 3: Vitest + React Testing Library Component Tests & Full Monorepo Verification

**Files:**

- Create: `packages/ui/src/ListingCard.test.tsx`
- Create: `packages/ui/src/SyncStatusBadge.test.tsx`
- Create: `packages/ui/src/ValidationAlertList.test.tsx`

### Specification

1. **`packages/ui/src/ListingCard.test.tsx`:**
   - Renders antique title, formatted price (`$1,250.00`), period/era, formatted dimensions (`36 × 84 × 2 IN · 42 kg` and without weight), SKU, primary image `<img>` with exact `src`/`alt`, and condition grade badge.
   - Verifies all 5 `ConditionGrade` labels (`EXCELLENT`, `VERY_GOOD`, `GOOD`, `FAIR`, `RESTORATION_REQUIRED`) and `data-condition` attribute.
   - Verifies accessible empty-media placeholder (`role="img"`, `"No image available"`) when `mediaUrls: []`.
   - Verifies optional `footer` slot and custom `className`.

2. **`packages/ui/src/SyncStatusBadge.test.tsx`:**
   - Verifies all 5 `SyncStatus` states (`DRAFT`, `READY`, `SYNCING`, `SYNCED`, `FAILED`) render expected label text, `data-status` attribute, and `role="status"`.
   - Verifies `<time dateTime="2026-12-10T14:30:00.000Z">` with deterministic formatted UTC text when `lastSyncedAt` is set.
   - Verifies `"Not synced yet"` when `lastSyncedAt` is `null`.

3. **`packages/ui/src/ValidationAlertList.test.tsx`:**
   - Renders nothing (`container.firstChild === null`) when `errors` is empty.
   - Renders `role="alert"` container, default or custom `title`, and every `ValidationFieldError`'s `field`, `message`, and `code`.
   - Integrates with `validateForWixSync(...)` from `@salvage/types` on an invalid listing and asserts the resulting schema field errors render cleanly.

### Verification Steps

- [ ] Format all 3 Task 3 test files with Prettier.
- [ ] Run full monorepo verification suite (all must exit `0`):
  - `pnpm install --frozen-lockfile`
  - `pnpm run check:adr`
  - `pnpm run build`
  - `pnpm run typecheck`
  - `pnpm run lint`
  - `pnpm run test`
- [ ] Commit Task 3 files (`test(ui): add React Testing Library unit tests for shared UI components (#9)`).
