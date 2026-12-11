# 0009 — Next.js 15 App Router apps with server-side Wix sync orchestration

- **Date:** 2026-12-10
- **Status:** Accepted

## Context

Issue #10 transitions `apps/dealer-portal` (`@salvage/dealer-portal`) from a workspace placeholder into an operational Next.js 15 App Router application backed by PostgreSQL (`@salvage/db`), the Wix Stores client (`@salvage/wix-client`), and shared React 19 UI components (`@salvage/ui`), with `apps/storefront` following on a separate port. Running Next.js in an offline-first monorepo (ADR-0002) with native `pg` drivers, Drizzle ORM, workspace ESM packages, and strict TypeScript (ADR-0001) requires consistent App Router configuration, HMR-safe server singletons, and strict boundaries keeping Wix credentials and database access off the client bundle.

## Decision

Standardize Next.js 15 App Router + React 19 web applications in `apps/` with the following structural conventions:

1. **Dedicated local ports:** `apps/dealer-portal` binds to port `3003` (`next dev -p 3003` / `next start -p 3003`) and `apps/storefront` binds to port `3002` (`next dev -p 3002` / `next start -p 3002`), avoiding conflicts with common local services on `3000`/`3001`.
2. **Next.js transpilation, native externals & ESM extension aliases:** `next.config.mjs` transpiles internal workspace ESM packages (`@salvage/types`, `@salvage/ui`, `@salvage/wix-client`) via `transpilePackages`, keeps `pg` and `@salvage/db` server-external via `serverExternalPackages: ["pg", "@salvage/db"]` so Node.js PostgreSQL pooling is never bundled into client or edge chunks, and configures `webpack.resolve.extensionAlias` (`".js": [".ts", ".tsx", ".js", ".jsx"]`) so NodeNext `.js` relative imports inside workspace TypeScript sources resolve during Next.js bundling.
3. **Offline-safe builds & dynamic rendering:** App Router pages that query PostgreSQL or live services opt into `export const dynamic = "force-dynamic"` so `next build` succeeds without live database connectivity, and avoid external font downloads (`next/font/google`) or remote build-time network calls.
4. **TypeScript typegen & ESLint integration:** `typecheck` runs `next typegen && tsc --noEmit -p tsconfig.json` so generated `.next/types/**/*.ts` route types are validated under strict TypeScript; `eslint.config.mjs` ignores `**/next-env.d.ts` while retaining lint enforcement over all application code.
5. **HMR-safe server singletons & injectable sync orchestration:** `apps/dealer-portal/src/lib/runtime.ts` caches `DbClientHandle` (`__salvageDealerPortalDb`) and `WixClient` (`__salvageDealerPortalWixClient`) on `globalThis` to prevent PostgreSQL pool exhaustion and preserve catalog version caching across Next.js HMR reloads. Route handlers and server-side sync orchestrators accept injectable service dependencies (defaulting to `getDealerPortalServices()`) and keep `WIX_API_KEY`, `WIX_SITE_ID`, `WIX_ACCOUNT_ID`, and `DATABASE_URL` strictly server-side.

## Consequences

- `apps/dealer-portal` and downstream Next.js apps share a single React 19 instance with `@salvage/ui` and avoid bundling `pg` or Wix credentials into client bundles.
- Production builds (`next build`) and TypeScript checks (`next typegen && tsc --noEmit`) run deterministically offline without a running PostgreSQL instance or outbound internet access.
- Dependency injection in server-side sync orchestration enables fast, deterministic unit and route-handler tests against mocks without requiring live database or Wix API connections.
- Keeping `apps/dealer-portal/src/index.ts` alongside App Router files preserves the ADR-0004 workspace contract check.
