# Database Schema & Seed Fixtures (`packages/db`, Issue #6) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement the PostgreSQL persistence layer in `@salvage/db` (`packages/db`) using Drizzle ORM and `pg` with versioned idempotent SQL migrations (`listings` and `sync_events`), a typed repository with sync state-transition enforcement and audit logging, deterministic idempotent seed fixtures (`pnpm db:seed`), automated PostgreSQL integration tests, and ADR 0007 documenting the ORM choice.

**Architecture:** Use Drizzle ORM (`drizzle-orm` + `drizzle-kit`) over `pg` (`node-postgres`) so migrations and queries execute as pure TypeScript/ESM with zero native query-engine binary downloads in offline sandboxes. Define PostgreSQL enums and tables (`listings`, `sync_events`) in `packages/db/src/schema.ts`, generate versioned SQL migrations under `packages/db/drizzle/`, expose `createDbClient`, `runMigrations`, `createListingRepository`, and `seedDatabase` from `@salvage/db`, and wire `migrate` / `seed` CLIs (`packages/db/package.json`) to auto-build `@salvage/db...` before running compiled ESM so `pnpm run setup` succeeds on a clean checkout before `pnpm run build`.

**Tech Stack:** PostgreSQL `16.4-alpine`, Drizzle ORM (`^0.45.4`), Drizzle Kit (`^0.31.11`), `pg` (`^8.23.1`), `@types/pg` (`^8.23.1`), `@salvage/types` (Zod v4), TypeScript 5.9 (strict ESM), Vitest 4, Turborepo, pnpm workspaces.

## Global Constraints

- From Issue #6: Configure ORM (Drizzle ORM + `pg`) in `packages/db` connected to PostgreSQL via `DATABASE_URL` (zero hardcoded credentials).
- From Issue #6: Create initial schema and versioned migration for `listings` and `sync_events` (tracking sync attempts, target catalog version, HTTP status, retry count, and error messages).
- From Issue #6: Build typed repository functions for CRUD operations and sync state transitions (`DRAFT`, `READY`, `SYNCING`, `SYNCED`, `FAILED`).
- From Issue #6: Create deterministic seed fixtures (`pnpm db:seed`) with sample antique listings across multiple states.
- From Issue #6: Add integration tests verifying migrations, constraints (unique `sku`), and repository queries against PostgreSQL.
- From Issue #6 Acceptance Criteria: `pnpm --filter @salvage/db migrate` and `seed` run idempotently on a clean database.
- From Issue #6 Acceptance Criteria: Unique SKU constraints and sync audit logging are verified by automated integration tests.
- From ADR-0001 / ADR-0004: All domain types (`Listing`, `CreateListingInput`, `UpdateListingInput`, `Dimensions`, `SyncStatus`, `ConditionGrade`, `SyncEvent`, `WixCatalogMode`) MUST come exclusively from `@salvage/types`; strict TypeScript with zero `any`; explicit `.js` relative ESM import extensions.
- From ADR-0002 / ADR-0003: Zero hardcoded credentials; tests default to local PostgreSQL (`127.0.0.1:5432`) via `scripts/vitest.setup.mjs` with zero outbound network calls; CI runs `SKIP_DOCKER=1 pnpm run setup` before `pnpm run build`, so `migrate` and `seed` MUST build `@salvage/db...` before running `dist/*.js`.
- From ADR-0006: Because Issue #6 introduces the ORM and `packages/db/drizzle/` migrations, add **ADR 0007** under `docs/adr/`, update `docs/adr/README.md`, and keep `pnpm run check:adr` passing.
- Git hygiene: Work on branch `feat/issue-6-db-schema-and-seeds`; stage only files touched by each task (do not touch, revert, or stage unrelated unstaged edits such as `README.md`).

---

## File Structure

| File                                                                | Responsibility                                                                                                                                                                                   |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `packages/db/package.json`                                          | Adds `drizzle-orm`, `pg`, `drizzle-kit`, `@types/pg`, plus working `migrate`, `seed`, and `db:generate` scripts.                                                                                 |
| `packages/db/drizzle.config.ts`                                     | Drizzle Kit configuration pointing at `./src/schema.ts` and output `./drizzle`.                                                                                                                  |
| `packages/db/src/schema.ts`                                         | Drizzle PostgreSQL enums (`sync_status`, `condition_grade`, `wix_catalog_mode`, `sync_event_status`) and `listings` / `sync_events` table definitions with unique `sku` and indexed foreign key. |
| `packages/db/drizzle/0000_initial.sql`                              | Versioned initial SQL migration generated by `drizzle-kit generate` (with `drizzle/meta/_journal.json` and snapshot).                                                                            |
| `packages/db/src/client.ts`                                         | `createDbClient(connectionString?)` wrapping `pg.Pool` + Drizzle schema instance with explicit `close()` lifecycle and env-only `DATABASE_URL` resolution.                                       |
| `packages/db/src/migrate.ts`                                        | `runMigrations(options?)` applying `packages/db/drizzle` migrations idempotently via Drizzle's `migrate()`.                                                                                      |
| `packages/db/src/migrate-cli.ts`                                    | Executable ESM CLI for `pnpm --filter @salvage/db migrate` (applies `.env` defaults if `DATABASE_URL` unset, runs migrations, exits cleanly).                                                    |
| `packages/db/src/errors.ts`                                         | Typed persistence errors: `DuplicateSkuError`, `ListingNotFoundError`, `InvalidSyncStateTransitionError`, plus Postgres `23505` detection helper.                                                |
| `packages/db/src/repository.ts`                                     | `ALLOWED_SYNC_TRANSITIONS`, `createListingRepository(db)` implementing CRUD, state transitions, and sync event audit logging mapped to `@salvage/types`.                                         |
| `packages/db/src/seed.ts`                                           | Deterministic `SEED_LISTINGS` (across `DRAFT`, `READY`, `SYNCED`, `FAILED`), `SEED_SYNC_EVENTS`, and idempotent `seedDatabase(db)`.                                                              |
| `packages/db/src/seed-cli.ts`                                       | Executable ESM CLI for `pnpm --filter @salvage/db seed`.                                                                                                                                         |
| `packages/db/src/index.ts`                                          | Barrel exporting `DB_PACKAGE_INFO`, `ListingRepositoryContract`, schema tables, client, migrator, repository, errors, and seed helpers.                                                          |
| `packages/db/src/repository.test.ts`                                | Unit tests for state-transition rules and PostgreSQL unique-violation (`23505`) error mapping (no DB required).                                                                                  |
| `packages/db/src/db.integration.test.ts`                            | PostgreSQL integration tests verifying idempotent migrations, CRUD, unique `sku` constraint, sync state transitions, audit logging, cascade delete, and idempotent `seedDatabase`.               |
| `docs/adr/0007-drizzle-orm-and-postgres-persistence-layer.md`       | ADR 0007 recording the Drizzle ORM + `pg` decision and idempotent migration/seed contract.                                                                                                       |
| `docs/adr/README.md`                                                | Indexes ADR 0007.                                                                                                                                                                                |
| `scripts/lib/adr-drift.mjs` & `scripts/__tests__/adr-drift.test.ts` | Adds `[ADR-0007]` drift invariant verifying `packages/db/drizzle/` and Drizzle dependency wiring.                                                                                                |

---

### Task 1: Drizzle ORM Setup, PostgreSQL Schema & Initial Versioned Migration

**Files:**

- Modify: `packages/db/package.json`
- Modify: `pnpm-lock.yaml` (via `pnpm add`)
- Create: `packages/db/drizzle.config.ts`
- Create: `packages/db/src/schema.ts`
- Create: `packages/db/src/client.ts`
- Create: `packages/db/src/migrate.ts`
- Create: `packages/db/src/migrate-cli.ts`
- Create: `packages/db/drizzle/0000_initial.sql` & `packages/db/drizzle/meta/*` (generated via `drizzle-kit generate`)

**Interfaces:**

- Consumes: `@salvage/types` (`Dimensions`, `SyncStatus`, `ConditionGrade`, `WixCatalogMode`, `SyncEventStatus`).
- Produces:
  - Tables/enums in `packages/db/src/schema.ts`: `syncStatusEnum`, `conditionGradeEnum`, `wixCatalogModeEnum`, `syncEventStatusEnum`, `listings`, `syncEvents`, `dbSchema`, `ListingRow`, `NewListingRow`, `SyncEventRow`, `NewSyncEventRow`
  - `createDbClient(connectionString?: string): { db: SalvageDb; pool: Pool; close: () => Promise<void> }`
  - `resolveMigrationsFolder(): string`
  - `runMigrations(options?: { connectionString?: string; migrationsFolder?: string }): Promise<void>`

- [ ] **Step 1: Install `drizzle-orm`, `pg`, `drizzle-kit`, and `@types/pg` in `packages/db`**

Run:

```bash
pnpm --filter @salvage/db add drizzle-orm@^0.45.4 pg@^8.23.1
pnpm --filter @salvage/db add -D drizzle-kit@^0.31.11 @types/pg@^8.23.1
```

Expected: `packages/db/package.json` and `pnpm-lock.yaml` updated cleanly.

- [ ] **Step 2: Create `packages/db/src/schema.ts` and `packages/db/drizzle.config.ts`**

Create `packages/db/src/schema.ts`:

```ts
import type { Dimensions } from "@salvage/types";
import {
  char,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

export const syncStatusEnum = pgEnum("sync_status", [
  "DRAFT",
  "READY",
  "SYNCING",
  "SYNCED",
  "FAILED",
]);

export const conditionGradeEnum = pgEnum("condition_grade", [
  "EXCELLENT",
  "VERY_GOOD",
  "GOOD",
  "FAIR",
  "RESTORATION_REQUIRED",
]);

export const wixCatalogModeEnum = pgEnum("wix_catalog_mode", ["V1", "V3"]);

export const syncEventStatusEnum = pgEnum("sync_event_status", ["SUCCESS", "FAILED"]);

export const listings = pgTable("listings", {
  id: uuid("id").defaultRandom().primaryKey(),
  sku: varchar("sku", { length: 64 }).notNull().unique(),
  title: varchar("title", { length: 160 }).notNull(),
  description: text("description").notNull().default(""),
  price: numeric("price", { precision: 12, scale: 2 }).notNull(),
  currency: char("currency", { length: 3 }).notNull().default("USD"),
  dimensions: jsonb("dimensions").$type<Dimensions>().notNull(),
  conditionGrade: conditionGradeEnum("condition_grade").notNull(),
  periodEra: varchar("period_era", { length: 100 }).notNull(),
  mediaUrls: jsonb("media_urls").$type<string[]>().notNull().default([]),
  syncStatus: syncStatusEnum("sync_status").notNull().default("DRAFT"),
  wixProductId: varchar("wix_product_id", { length: 128 }),
  lastSyncedAt: timestamp("last_synced_at", { withTimezone: true, mode: "date" }),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
});

export const syncEvents = pgTable(
  "sync_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    listingId: uuid("listing_id")
      .notNull()
      .references(() => listings.id, { onDelete: "cascade" }),
    catalogVersion: wixCatalogModeEnum("catalog_version").notNull(),
    status: syncEventStatusEnum("status").notNull(),
    httpStatus: integer("http_status"),
    retryCount: integer("retry_count").notNull().default(0),
    errorMessage: text("error_message"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (table) => [index("sync_events_listing_created_idx").on(table.listingId, table.createdAt)],
);

export const dbSchema = {
  listings,
  syncEvents,
};

export type ListingRow = typeof listings.$inferSelect;
export type NewListingRow = typeof listings.$inferInsert;
export type SyncEventRow = typeof syncEvents.$inferSelect;
export type NewSyncEventRow = typeof syncEvents.$inferInsert;
```

Create `packages/db/drizzle.config.ts`:

```ts
import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/schema.ts",
  out: "./drizzle",
  strict: true,
  verbose: true,
});
```

- [ ] **Step 3: Generate the initial versioned SQL migration via Drizzle Kit**

Run: `pnpm --filter @salvage/db exec drizzle-kit generate --name initial`
Expected: Creates `packages/db/drizzle/0000_initial.sql` and `packages/db/drizzle/meta/_journal.json` + snapshot JSON. Verify `0000_initial.sql` defines `listings` (with `UNIQUE` on `sku`), `sync_events` (with foreign key to `listings(id) ON DELETE cascade`), and all 4 PostgreSQL enum types.

Format generated JSON metadata with Prettier:
Run: `pnpm exec prettier --write packages/db/drizzle/meta/*.json packages/db/drizzle.config.ts packages/db/src/schema.ts`

- [ ] **Step 4: Implement `packages/db/src/client.ts`, `packages/db/src/migrate.ts`, and `packages/db/src/migrate-cli.ts`**

Create `packages/db/src/client.ts`:

```ts
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { dbSchema } from "./schema.js";

export type SalvageDb = NodePgDatabase<typeof dbSchema>;

export interface DbClientHandle {
  readonly db: SalvageDb;
  readonly pool: Pool;
  close(): Promise<void>;
}

function readDatabaseUrlFromRootEnv(): string | undefined {
  const repoRoot = resolve(fileURLToPath(new URL("../../..", import.meta.url)));
  for (const filename of [".env", ".env.example"]) {
    const filePath = resolve(repoRoot, filename);
    if (!existsSync(filePath)) {
      continue;
    }
    const content = readFileSync(filePath, "utf8");
    const match = /^DATABASE_URL=(.+)$/m.exec(content);
    if (match?.[1]) {
      return match[1].trim().replace(/^["']|["']$/g, "");
    }
  }
  return undefined;
}

export function resolveDatabaseUrl(connectionString?: string): string {
  const url = connectionString ?? process.env.DATABASE_URL ?? readDatabaseUrlFromRootEnv();
  if (!url || url.trim().length === 0) {
    throw new Error(
      "DATABASE_URL is not configured. Copy .env.example to .env or inject DATABASE_URL via environment variables.",
    );
  }
  return url;
}

export function createDbClient(connectionString?: string): DbClientHandle {
  const pool = new Pool({
    connectionString: resolveDatabaseUrl(connectionString),
  });
  const db = drizzle(pool, { schema: dbSchema });

  return {
    db,
    pool,
    async close() {
      await pool.end();
    },
  };
}
```

Create `packages/db/src/migrate.ts`:

```ts
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { createDbClient } from "./client.js";

export function resolveMigrationsFolder(): string {
  return resolve(fileURLToPath(new URL("../drizzle", import.meta.url)));
}

export interface RunMigrationsOptions {
  readonly connectionString?: string;
  readonly migrationsFolder?: string;
}

export async function runMigrations(options: RunMigrationsOptions = {}): Promise<void> {
  const client = createDbClient(options.connectionString);
  const migrationsFolder = options.migrationsFolder ?? resolveMigrationsFolder();

  try {
    await migrate(client.db, { migrationsFolder });
  } finally {
    await client.close();
  }
}
```

Create `packages/db/src/migrate-cli.ts`:

```ts
import { runMigrations } from "./migrate.js";

runMigrations()
  .then(() => {
    console.log("[db] Migrations applied successfully.");
  })
  .catch((error: unknown) => {
    console.error(
      `[db] Migration failed: ${error instanceof Error ? error.message : String(error)}`,
    );
    process.exit(1);
  });
```

- [ ] **Step 5: Update `packages/db/package.json` scripts (`migrate`, `db:generate`) and verify build + typecheck + idempotent migration**

Update `packages/db/package.json` `"scripts"`:

```json
  "scripts": {
    "build": "tsc -p tsconfig.build.json",
    "dev": "tsc -w -p tsconfig.build.json",
    "lint": "eslint .",
    "typecheck": "tsc --noEmit -p tsconfig.json",
    "test": "vitest run",
    "db:generate": "drizzle-kit generate",
    "migrate": "pnpm --filter @salvage/db... build && node dist/migrate-cli.js",
    "seed": "node -e \"console.log('[db] Seed fixtures pending Task 3.')\"",
    "clean": "node -e \"require('node:fs').rmSync('dist', { recursive: true, force: true })\""
  }
```

Run:

```bash
pnpm --filter @salvage/db typecheck
pnpm --filter @salvage/db lint
pnpm --filter @salvage/db build
```

Expected: All exit `0`.

- [ ] **Step 6: Commit**

```bash
git add packages/db/package.json pnpm-lock.yaml packages/db/drizzle.config.ts packages/db/src/schema.ts packages/db/src/client.ts packages/db/src/migrate.ts packages/db/src/migrate-cli.ts packages/db/drizzle
git commit -m "feat(db): configure Drizzle ORM, schema, and initial PostgreSQL migration (#6)"
```

---

### Task 2: Typed Persistence Errors & Listing Repository (`errors.ts`, `repository.ts`)

**Files:**

- Create: `packages/db/src/errors.ts`
- Create: `packages/db/src/repository.ts`
- Test: `packages/db/src/repository.test.ts`

**Interfaces:**

- Consumes: `dbSchema`, `listings`, `syncEvents`, `ListingRow`, `SyncEventRow` from `./schema.js`; `SalvageDb` from `./client.js`; `CreateListingInputSchema`, `UpdateListingInputSchema`, `ListingSchema`, `SyncEventSchema`, and domain types from `@salvage/types`.
- Produces:
  - `DuplicateSkuError`, `ListingNotFoundError`, `InvalidSyncStateTransitionError`, `isPgUniqueViolation(error: unknown): boolean`
  - `ALLOWED_SYNC_TRANSITIONS: Readonly<Record<SyncStatus, readonly SyncStatus[]>>`
  - `canTransitionSyncStatus(from: SyncStatus, to: SyncStatus): boolean`
  - `ListingRepository` interface & `createListingRepository(db: SalvageDb): ListingRepository`

- [ ] **Step 1: Write the failing unit tests for state transitions and error detection**

Create `packages/db/src/repository.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import {
  DuplicateSkuError,
  InvalidSyncStateTransitionError,
  ListingNotFoundError,
  isPgUniqueViolation,
} from "./errors.js";
import { canTransitionSyncStatus } from "./repository.js";

describe("sync state transition rules", () => {
  it("permits valid lifecycle transitions across DRAFT, READY, SYNCING, SYNCED, and FAILED", () => {
    expect(canTransitionSyncStatus("DRAFT", "READY")).toBe(true);
    expect(canTransitionSyncStatus("DRAFT", "SYNCING")).toBe(true);
    expect(canTransitionSyncStatus("READY", "DRAFT")).toBe(true);
    expect(canTransitionSyncStatus("READY", "SYNCING")).toBe(true);
    expect(canTransitionSyncStatus("SYNCING", "SYNCED")).toBe(true);
    expect(canTransitionSyncStatus("SYNCING", "FAILED")).toBe(true);
    expect(canTransitionSyncStatus("SYNCED", "READY")).toBe(true);
    expect(canTransitionSyncStatus("SYNCED", "SYNCING")).toBe(true);
    expect(canTransitionSyncStatus("FAILED", "DRAFT")).toBe(true);
    expect(canTransitionSyncStatus("FAILED", "READY")).toBe(true);
    expect(canTransitionSyncStatus("FAILED", "SYNCING")).toBe(true);
    expect(canTransitionSyncStatus("READY", "READY")).toBe(true);
  });

  it("blocks invalid direct jumps such as DRAFT -> SYNCED or READY -> SYNCED", () => {
    expect(canTransitionSyncStatus("DRAFT", "SYNCED")).toBe(false);
    expect(canTransitionSyncStatus("DRAFT", "FAILED")).toBe(false);
    expect(canTransitionSyncStatus("READY", "SYNCED")).toBe(false);
    expect(canTransitionSyncStatus("SYNCED", "DRAFT")).toBe(false);
    expect(canTransitionSyncStatus("SYNCED", "FAILED")).toBe(false);
  });
});

describe("database error helpers", () => {
  it("identifies direct and Drizzle-wrapped PostgreSQL 23505 unique constraint violations", () => {
    expect(isPgUniqueViolation({ code: "23505" })).toBe(true);
    expect(isPgUniqueViolation({ cause: { code: "23505" } })).toBe(true);
    expect(isPgUniqueViolation({ code: "23503" })).toBe(false);
    expect(isPgUniqueViolation(new Error("generic"))).toBe(false);
    expect(isPgUniqueViolation(null)).toBe(false);
  });

  it("formats typed domain error messages clearly", () => {
    expect(new DuplicateSkuError("ANT-001").message).toContain("ANT-001");
    expect(new ListingNotFoundError("id-123").message).toContain("id-123");
    expect(new InvalidSyncStateTransitionError("DRAFT", "SYNCED").message).toContain(
      "DRAFT -> SYNCED",
    );
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @salvage/db test`
Expected: FAIL (`Failed to resolve import "./errors.js"`).

- [ ] **Step 3: Implement `packages/db/src/errors.ts` and `packages/db/src/repository.ts`**

Create `packages/db/src/errors.ts`:

```ts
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

function getPgErrorCode(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null) {
    return undefined;
  }

  if ("code" in error && typeof error.code === "string") {
    return error.code;
  }

  if ("cause" in error) {
    return getPgErrorCode(error.cause);
  }

  return undefined;
}

export function isPgUniqueViolation(error: unknown): boolean {
  return getPgErrorCode(error) === "23505";
}
```

Create `packages/db/src/repository.ts`:

```ts
import {
  CreateListingInputSchema,
  ListingSchema,
  SyncEventSchema,
  UpdateListingInputSchema,
  type CreateListingInput,
  type Listing,
  type SyncEvent,
  type SyncStatus,
  type UpdateListingInput,
} from "@salvage/types";
import { asc, desc, eq } from "drizzle-orm";
import type { SalvageDb } from "./client.js";
import {
  DuplicateSkuError,
  InvalidSyncStateTransitionError,
  ListingNotFoundError,
  isPgUniqueViolation,
} from "./errors.js";
import { listings, syncEvents, type ListingRow, type SyncEventRow } from "./schema.js";

export const ALLOWED_SYNC_TRANSITIONS: Readonly<Record<SyncStatus, readonly SyncStatus[]>> = {
  DRAFT: ["DRAFT", "READY", "SYNCING"],
  READY: ["READY", "DRAFT", "SYNCING"],
  SYNCING: ["SYNCING", "SYNCED", "FAILED"],
  SYNCED: ["SYNCED", "READY", "SYNCING"],
  FAILED: ["FAILED", "DRAFT", "READY", "SYNCING"],
};

export function canTransitionSyncStatus(from: SyncStatus, to: SyncStatus): boolean {
  return ALLOWED_SYNC_TRANSITIONS[from].includes(to);
}

export function mapListingRow(row: ListingRow): Listing {
  return ListingSchema.parse({
    id: row.id,
    sku: row.sku,
    title: row.title,
    description: row.description,
    price: Number(row.price),
    currency: row.currency.trim(),
    dimensions: row.dimensions,
    conditionGrade: row.conditionGrade,
    periodEra: row.periodEra,
    mediaUrls: row.mediaUrls,
    syncStatus: row.syncStatus,
    wixProductId: row.wixProductId ?? null,
    lastSyncedAt: row.lastSyncedAt ? row.lastSyncedAt.toISOString() : null,
  });
}

export function mapSyncEventRow(row: SyncEventRow): SyncEvent {
  return SyncEventSchema.parse({
    id: row.id,
    listingId: row.listingId,
    catalogVersion: row.catalogVersion,
    status: row.status,
    httpStatus: row.httpStatus ?? null,
    retryCount: row.retryCount,
    errorMessage: row.errorMessage ?? null,
    createdAt: row.createdAt.toISOString(),
  });
}

export interface ListListingsFilter {
  readonly syncStatus?: SyncStatus;
}

export interface TransitionSyncStatusOptions {
  readonly wixProductId?: Listing["wixProductId"];
  readonly lastSyncedAt?: Listing["lastSyncedAt"];
}

export interface ListingRepositoryContract {
  list(filter?: ListListingsFilter): Promise<Listing[]>;
  findById(id: Listing["id"]): Promise<Listing | null>;
  findBySku(sku: Listing["sku"]): Promise<Listing | null>;
  create(input: CreateListingInput): Promise<Listing>;
  update(id: Listing["id"], patch: UpdateListingInput): Promise<Listing>;
  deleteById(id: Listing["id"]): Promise<boolean>;
  transitionSyncStatus(
    id: Listing["id"],
    nextStatus: SyncStatus,
    options?: TransitionSyncStatusOptions,
  ): Promise<Listing>;
  updateSyncStatus(
    id: Listing["id"],
    status: SyncStatus,
    wixProductId?: Listing["wixProductId"],
  ): Promise<Listing>;
  recordSyncEvent(event: Omit<SyncEvent, "id" | "createdAt">): Promise<SyncEvent>;
  listSyncEvents(listingId: Listing["id"]): Promise<SyncEvent[]>;
}

export function createListingRepository(db: SalvageDb): ListingRepositoryContract {
  const findById = async (id: Listing["id"]): Promise<Listing | null> => {
    const rows = await db.select().from(listings).where(eq(listings.id, id)).limit(1);
    const row = rows[0];
    return row ? mapListingRow(row) : null;
  };

  const transitionSyncStatus = async (
    id: Listing["id"],
    nextStatus: SyncStatus,
    options: TransitionSyncStatusOptions = {},
  ): Promise<Listing> => {
    const existing = await findById(id);
    if (!existing) {
      throw new ListingNotFoundError(id);
    }

    if (!canTransitionSyncStatus(existing.syncStatus, nextStatus)) {
      throw new InvalidSyncStateTransitionError(existing.syncStatus, nextStatus);
    }

    const nextWixProductId =
      options.wixProductId !== undefined ? options.wixProductId : existing.wixProductId;
    const nextLastSyncedAt =
      options.lastSyncedAt !== undefined
        ? options.lastSyncedAt
          ? new Date(options.lastSyncedAt)
          : null
        : nextStatus === "SYNCED"
          ? new Date()
          : existing.lastSyncedAt
            ? new Date(existing.lastSyncedAt)
            : null;

    const rows = await db
      .update(listings)
      .set({
        syncStatus: nextStatus,
        wixProductId: nextWixProductId,
        lastSyncedAt: nextLastSyncedAt,
        updatedAt: new Date(),
      })
      .where(eq(listings.id, id))
      .returning();

    const updated = rows[0];
    if (!updated) {
      throw new ListingNotFoundError(id);
    }
    return mapListingRow(updated);
  };

  return {
    async list(filter?: ListListingsFilter): Promise<Listing[]> {
      const baseQuery = db.select().from(listings);
      const rows = filter?.syncStatus
        ? await baseQuery
            .where(eq(listings.syncStatus, filter.syncStatus))
            .orderBy(desc(listings.createdAt), asc(listings.sku))
        : await baseQuery.orderBy(desc(listings.createdAt), asc(listings.sku));

      return rows.map(mapListingRow);
    },

    findById,

    async findBySku(sku: Listing["sku"]): Promise<Listing | null> {
      const rows = await db.select().from(listings).where(eq(listings.sku, sku)).limit(1);
      const row = rows[0];
      return row ? mapListingRow(row) : null;
    },

    async create(input: CreateListingInput): Promise<Listing> {
      const parsed = CreateListingInputSchema.parse(input);
      try {
        const rows = await db
          .insert(listings)
          .values({
            sku: parsed.sku,
            title: parsed.title,
            description: parsed.description,
            price: parsed.price.toFixed(2),
            currency: parsed.currency,
            dimensions: parsed.dimensions,
            conditionGrade: parsed.conditionGrade,
            periodEra: parsed.periodEra,
            mediaUrls: parsed.mediaUrls,
            syncStatus: parsed.syncStatus,
          })
          .returning();

        const created = rows[0];
        if (!created) {
          throw new Error("Failed to insert listing row.");
        }
        return mapListingRow(created);
      } catch (error) {
        if (isPgUniqueViolation(error)) {
          throw new DuplicateSkuError(parsed.sku);
        }
        throw error;
      }
    },

    async update(id: Listing["id"], patch: UpdateListingInput): Promise<Listing> {
      const parsed = UpdateListingInputSchema.parse(patch);
      const updateValues: Partial<typeof listings.$inferInsert> = {
        updatedAt: new Date(),
      };

      if (parsed.sku !== undefined) updateValues.sku = parsed.sku;
      if (parsed.title !== undefined) updateValues.title = parsed.title;
      if (parsed.description !== undefined) updateValues.description = parsed.description;
      if (parsed.price !== undefined) updateValues.price = parsed.price.toFixed(2);
      if (parsed.currency !== undefined) updateValues.currency = parsed.currency;
      if (parsed.dimensions !== undefined) updateValues.dimensions = parsed.dimensions;
      if (parsed.conditionGrade !== undefined) updateValues.conditionGrade = parsed.conditionGrade;
      if (parsed.periodEra !== undefined) updateValues.periodEra = parsed.periodEra;
      if (parsed.mediaUrls !== undefined) updateValues.mediaUrls = parsed.mediaUrls;
      if (parsed.syncStatus !== undefined) updateValues.syncStatus = parsed.syncStatus;

      try {
        const rows = await db
          .update(listings)
          .set(updateValues)
          .where(eq(listings.id, id))
          .returning();

        const updated = rows[0];
        if (!updated) {
          throw new ListingNotFoundError(id);
        }
        return mapListingRow(updated);
      } catch (error) {
        if (isPgUniqueViolation(error) && parsed.sku) {
          throw new DuplicateSkuError(parsed.sku);
        }
        throw error;
      }
    },

    async deleteById(id: Listing["id"]): Promise<boolean> {
      const rows = await db.delete(listings).where(eq(listings.id, id)).returning({
        id: listings.id,
      });
      return rows.length > 0;
    },

    transitionSyncStatus,

    async updateSyncStatus(
      id: Listing["id"],
      status: SyncStatus,
      wixProductId?: Listing["wixProductId"],
    ): Promise<Listing> {
      return transitionSyncStatus(id, status, {
        ...(wixProductId !== undefined ? { wixProductId } : {}),
      });
    },

    async recordSyncEvent(event: Omit<SyncEvent, "id" | "createdAt">): Promise<SyncEvent> {
      const rows = await db
        .insert(syncEvents)
        .values({
          listingId: event.listingId,
          catalogVersion: event.catalogVersion,
          status: event.status,
          httpStatus: event.httpStatus,
          retryCount: event.retryCount,
          errorMessage: event.errorMessage,
        })
        .returning();

      const created = rows[0];
      if (!created) {
        throw new Error("Failed to insert sync event row.");
      }
      return mapSyncEventRow(created);
    },

    async listSyncEvents(listingId: Listing["id"]): Promise<SyncEvent[]> {
      const rows = await db
        .select()
        .from(syncEvents)
        .where(eq(syncEvents.listingId, listingId))
        .orderBy(desc(syncEvents.createdAt));

      return rows.map(mapSyncEventRow);
    },
  };
}
```

- [ ] **Step 4: Run tests, typecheck, and lint**

Run:

```bash
pnpm exec prettier --write packages/db/src/errors.ts packages/db/src/repository.ts packages/db/src/repository.test.ts
pnpm --filter @salvage/db test
pnpm --filter @salvage/db typecheck
pnpm --filter @salvage/db lint
```

Expected: `repository.test.ts` (`4` tests) + `index.test.ts` (`1` test) pass, typecheck & lint exit `0`.

- [ ] **Step 5: Commit**

```bash
git add packages/db/src/errors.ts packages/db/src/repository.ts packages/db/src/repository.test.ts
git commit -m "feat(db): add typed listing repository, sync state transitions, and domain errors (#6)"
```

---

### Task 3: Deterministic Seed Fixtures, Seed CLI & Barrel Exports (`seed.ts`, `seed-cli.ts`, `index.ts`)

**Files:**

- Create: `packages/db/src/seed.ts`
- Create: `packages/db/src/seed-cli.ts`
- Modify: `packages/db/src/index.ts`
- Modify: `packages/db/package.json`

**Interfaces:**

- Consumes: `listings`, `syncEvents` from `./schema.js`; `createDbClient`, `SalvageDb` from `./client.js`; `Listing`, `SyncEvent` from `@salvage/types`.
- Produces:
  - `SEED_LISTINGS: readonly Listing[]` (5 deterministic antique listings spanning `DRAFT`, `READY`, `SYNCED` ×2, and `FAILED`)
  - `SEED_SYNC_EVENTS: readonly SyncEvent[]` (deterministic audit trail for synced & failed listings)
  - `seedDatabase(db: SalvageDb): Promise<{ listingsUpserted: number; syncEventsInserted: number }>`
  - Full barrel exports in `packages/db/src/index.ts` and working `"seed"` script in `packages/db/package.json`.

- [ ] **Step 1: Create `packages/db/src/seed.ts` and `packages/db/src/seed-cli.ts`**

Create `packages/db/src/seed.ts`:

```ts
import { ListingSchema, SyncEventSchema, type Listing, type SyncEvent } from "@salvage/types";
import type { SalvageDb } from "./client.js";
import { listings, syncEvents } from "./schema.js";

export const SEED_LISTINGS: readonly Listing[] = [
  ListingSchema.parse({
    id: "10000000-0000-4000-8000-000000000001",
    sku: "SLV-1890-CHAIR-001",
    title: "Victorian Carved Mahogany Hall Chair",
    description:
      "Late 19th-century English mahogany hall chair featuring a hand-carved shield back and turned front legs.",
    price: 485,
    currency: "USD",
    dimensions: { width: 19, height: 37.5, depth: 17.5, unit: "IN", weightKg: 9.2 },
    conditionGrade: "VERY_GOOD",
    periodEra: "Victorian (1837-1901)",
    mediaUrls: [
      "https://images.salvagehub.example/slv-1890-chair-001-front.jpg",
      "https://images.salvagehub.example/slv-1890-chair-001-detail.jpg",
    ],
    syncStatus: "SYNCED",
    wixProductId: "wix-seed-prod-001",
    lastSyncedAt: "2026-12-09T10:00:00.000Z",
  }),
  ListingSchema.parse({
    id: "10000000-0000-4000-8000-000000000002",
    sku: "SLV-1925-LAMP-002",
    title: "Art Deco Hammered Brass Desk Lamp",
    description:
      "1920s hammered brass desk lamp with articulated gooseneck arm and original green cased-glass shade.",
    price: 320,
    currency: "USD",
    dimensions: { width: 11, height: 18, depth: 8.5, unit: "IN", weightKg: 3.4 },
    conditionGrade: "EXCELLENT",
    periodEra: "Art Deco (1920s)",
    mediaUrls: ["https://images.salvagehub.example/slv-1925-lamp-002-front.jpg"],
    syncStatus: "SYNCED",
    wixProductId: "wix-seed-prod-002",
    lastSyncedAt: "2026-12-09T10:15:00.000Z",
  }),
  ListingSchema.parse({
    id: "10000000-0000-4000-8000-000000000003",
    sku: "SLV-1958-CREDENZA-003",
    title: "Mid-Century Danish Teak Sideboard",
    description:
      "Danish teak sideboard with sliding tambour doors, dovetailed interior trays, and tapered legs.",
    price: 1650,
    currency: "USD",
    dimensions: { width: 72, height: 31, depth: 18, unit: "IN", weightKg: 54 },
    conditionGrade: "GOOD",
    periodEra: "Mid-Century Modern (1950s)",
    mediaUrls: ["https://images.salvagehub.example/slv-1958-credenza-003-front.jpg"],
    syncStatus: "READY",
    wixProductId: null,
    lastSyncedAt: null,
  }),
  ListingSchema.parse({
    id: "10000000-0000-4000-8000-000000000004",
    sku: "SLV-1875-MIRROR-004",
    title: "Giltwood Overmantel Mirror",
    description: "",
    price: 790,
    currency: "USD",
    dimensions: { width: 48, height: 34, depth: 3.5, unit: "IN" },
    conditionGrade: "RESTORATION_REQUIRED",
    periodEra: "Late 19th Century",
    mediaUrls: [],
    syncStatus: "DRAFT",
    wixProductId: null,
    lastSyncedAt: null,
  }),
  ListingSchema.parse({
    id: "10000000-0000-4000-8000-000000000005",
    sku: "SLV-1910-MANTEL-005",
    title: "Edwardian Cast Iron Fireplace Surround",
    description:
      "Original Edwardian cast-iron surround with floral relief tiles and intact hood damper.",
    price: 940,
    currency: "USD",
    dimensions: { width: 54, height: 49, depth: 7, unit: "IN", weightKg: 68 },
    conditionGrade: "FAIR",
    periodEra: "Edwardian (1901-1910)",
    mediaUrls: ["https://images.salvagehub.example/slv-1910-mantel-005-front.jpg"],
    syncStatus: "FAILED",
    wixProductId: null,
    lastSyncedAt: null,
  }),
];

export const SEED_SYNC_EVENTS: readonly SyncEvent[] = [
  SyncEventSchema.parse({
    id: "20000000-0000-4000-8000-000000000001",
    listingId: "10000000-0000-4000-8000-000000000001",
    catalogVersion: "V3",
    status: "SUCCESS",
    httpStatus: 200,
    retryCount: 0,
    errorMessage: null,
    createdAt: "2026-12-09T10:00:00.000Z",
  }),
  SyncEventSchema.parse({
    id: "20000000-0000-4000-8000-000000000002",
    listingId: "10000000-0000-4000-8000-000000000002",
    catalogVersion: "V3",
    status: "SUCCESS",
    httpStatus: 200,
    retryCount: 1,
    errorMessage: null,
    createdAt: "2026-12-09T10:15:00.000Z",
  }),
  SyncEventSchema.parse({
    id: "20000000-0000-4000-8000-000000000003",
    listingId: "10000000-0000-4000-8000-000000000005",
    catalogVersion: "V3",
    status: "FAILED",
    httpStatus: 429,
    retryCount: 3,
    errorMessage: "Wix API rate limit exceeded after 3 retries",
    createdAt: "2026-12-09T10:30:00.000Z",
  }),
];

export interface SeedResult {
  readonly listingsUpserted: number;
  readonly syncEventsInserted: number;
}

export async function seedDatabase(db: SalvageDb): Promise<SeedResult> {
  for (const item of SEED_LISTINGS) {
    await db
      .insert(listings)
      .values({
        id: item.id,
        sku: item.sku,
        title: item.title,
        description: item.description,
        price: item.price.toFixed(2),
        currency: item.currency,
        dimensions: item.dimensions,
        conditionGrade: item.conditionGrade,
        periodEra: item.periodEra,
        mediaUrls: item.mediaUrls,
        syncStatus: item.syncStatus,
        wixProductId: item.wixProductId,
        lastSyncedAt: item.lastSyncedAt ? new Date(item.lastSyncedAt) : null,
      })
      .onConflictDoUpdate({
        target: listings.sku,
        set: {
          title: item.title,
          description: item.description,
          price: item.price.toFixed(2),
          currency: item.currency,
          dimensions: item.dimensions,
          conditionGrade: item.conditionGrade,
          periodEra: item.periodEra,
          mediaUrls: item.mediaUrls,
          syncStatus: item.syncStatus,
          wixProductId: item.wixProductId,
          lastSyncedAt: item.lastSyncedAt ? new Date(item.lastSyncedAt) : null,
          updatedAt: new Date(),
        },
      });
  }

  let syncEventsInserted = 0;
  for (const event of SEED_SYNC_EVENTS) {
    const inserted = await db
      .insert(syncEvents)
      .values({
        id: event.id,
        listingId: event.listingId,
        catalogVersion: event.catalogVersion,
        status: event.status,
        httpStatus: event.httpStatus,
        retryCount: event.retryCount,
        errorMessage: event.errorMessage,
        createdAt: new Date(event.createdAt),
      })
      .onConflictDoNothing({ target: syncEvents.id })
      .returning({ id: syncEvents.id });

    syncEventsInserted += inserted.length;
  }

  return {
    listingsUpserted: SEED_LISTINGS.length,
    syncEventsInserted,
  };
}
```

Create `packages/db/src/seed-cli.ts`:

```ts
import { createDbClient } from "./client.js";
import { seedDatabase } from "./seed.js";

async function main() {
  const client = createDbClient();
  try {
    const result = await seedDatabase(client.db);
    console.log(
      `[db] Seed complete: ${result.listingsUpserted} listings upserted, ${result.syncEventsInserted} new sync events inserted.`,
    );
  } finally {
    await client.close();
  }
}

main().catch((error: unknown) => {
  console.error(`[db] Seed failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
```

- [ ] **Step 2: Update `packages/db/src/index.ts` and `packages/db/package.json` `"seed"` script**

Update `packages/db/src/index.ts`:

```ts
import type { WorkspacePackageInfo } from "@salvage/types";

export const DB_PACKAGE_INFO: WorkspacePackageInfo = {
  name: "@salvage/db",
  ready: true,
};

export * from "./schema.js";
export * from "./client.js";
export * from "./migrate.js";
export * from "./errors.js";
export * from "./repository.js";
export * from "./seed.js";
```

Update `packages/db/package.json` `"seed"` script to:
`"seed": "pnpm --filter @salvage/db... build && node dist/seed-cli.js"`

- [ ] **Step 3: Format and verify `migrate` and `seed` run idempotently against local PostgreSQL**

Run:

```bash
pnpm exec prettier --write packages/db/src/seed.ts packages/db/src/seed-cli.ts packages/db/src/index.ts packages/db/package.json
pnpm run setup
pnpm --filter @salvage/db migrate
pnpm --filter @salvage/db seed
```

Expected: All commands exit `0`; running `migrate` and `seed` a second time reports `0 new sync events inserted` and zero errors.

- [ ] **Step 4: Commit**

```bash
git add packages/db/src/seed.ts packages/db/src/seed-cli.ts packages/db/src/index.ts packages/db/package.json
git commit -m "feat(db): add deterministic seed fixtures, seed CLI, and barrel exports (#6)"
```

---

### Task 4: PostgreSQL Integration Tests (`packages/db/src/db.integration.test.ts`)

**Files:**

- Create: `packages/db/src/db.integration.test.ts`

**Interfaces:**

- Consumes: `createDbClient`, `runMigrations`, `createListingRepository`, `seedDatabase`, `SEED_LISTINGS`, `DuplicateSkuError`, `InvalidSyncStateTransitionError`, `ListingNotFoundError`, `listings` from `./index.js`.
- Produces: Automated PostgreSQL integration test suite verifying migrations, CRUD, unique `sku`, sync state transitions, sync audit logging, cascade deletion, and idempotent seeding.

- [ ] **Step 1: Write PostgreSQL integration tests in `packages/db/src/db.integration.test.ts`**

Create `packages/db/src/db.integration.test.ts`:

```ts
import { eq, like } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  DuplicateSkuError,
  InvalidSyncStateTransitionError,
  ListingNotFoundError,
  SEED_LISTINGS,
  createDbClient,
  createListingRepository,
  listings,
  runMigrations,
  seedDatabase,
  type DbClientHandle,
  type ListingRepositoryContract,
} from "./index.js";

const TEST_SKU_PREFIX = "ITEST-DB-";

describe("PostgreSQL persistence integration (@salvage/db)", () => {
  let client: DbClientHandle;
  let repo: ListingRepositoryContract;

  beforeAll(async () => {
    // Verify migrations apply cleanly and idempotently
    await runMigrations();
    await runMigrations();

    client = createDbClient();
    repo = createListingRepository(client.db);
  });

  beforeEach(async () => {
    await client.db.delete(listings).where(like(listings.sku, `${TEST_SKU_PREFIX}%`));
  });

  afterAll(async () => {
    await client.db.delete(listings).where(like(listings.sku, `${TEST_SKU_PREFIX}%`));
    await client.close();
  });

  it("supports full CRUD lifecycle and preserves canonical @salvage/types fields", async () => {
    const created = await repo.create({
      sku: `${TEST_SKU_PREFIX}CRUD-001`,
      title: "Georgian Walnut Tea Caddy",
      description: "Early 19th-century walnut tea caddy with brass escutcheon.",
      price: 275.5,
      currency: "USD",
      dimensions: { width: 9, height: 6.5, depth: 5, unit: "IN", weightKg: 1.3 },
      conditionGrade: "VERY_GOOD",
      periodEra: "Georgian (1714-1830)",
      mediaUrls: ["https://images.salvagehub.example/tea-caddy.jpg"],
      syncStatus: "DRAFT",
    });

    expect(created.id).toMatch(/^[0-9a-f-]{36}$/i);
    expect(created.price).toBe(275.5);
    expect(created.wixProductId).toBeNull();
    expect(created.lastSyncedAt).toBeNull();

    const bySku = await repo.findBySku(created.sku);
    expect(bySku).toEqual(created);

    const updated = await repo.update(created.id, {
      price: 299.95,
      title: "Georgian Walnut Tea Caddy (Restored)",
    });
    expect(updated.price).toBe(299.95);
    expect(updated.title).toBe("Georgian Walnut Tea Caddy (Restored)");
    expect(updated.currency).toBe("USD");
    expect(updated.mediaUrls).toEqual(["https://images.salvagehub.example/tea-caddy.jpg"]);

    const deleted = await repo.deleteById(created.id);
    expect(deleted).toBe(true);
    expect(await repo.findById(created.id)).toBeNull();
  });

  it("enforces unique SKU constraint at the database level", async () => {
    const sku = `${TEST_SKU_PREFIX}UNIQUE-001`;
    await repo.create({
      sku,
      title: "Cast Bronze Candelabra",
      description: "Pair of French bronze candelabra.",
      price: 410,
      currency: "USD",
      dimensions: { width: 12, height: 16, depth: 12, unit: "IN" },
      conditionGrade: "GOOD",
      periodEra: "Late 19th Century",
      mediaUrls: [],
      syncStatus: "DRAFT",
    });

    await expect(
      repo.create({
        sku,
        title: "Duplicate SKU Item",
        description: "Should fail unique SKU constraint.",
        price: 150,
        currency: "USD",
        dimensions: { width: 8, height: 8, depth: 8, unit: "IN" },
        conditionGrade: "FAIR",
        periodEra: "20th Century",
        mediaUrls: [],
        syncStatus: "DRAFT",
      }),
    ).rejects.toThrow(DuplicateSkuError);
  });

  it("enforces sync state transitions and records sync_events audit history with cascade delete", async () => {
    const listing = await repo.create({
      sku: `${TEST_SKU_PREFIX}SYNC-001`,
      title: "Arts & Crafts Oak Morris Chair",
      description: "Quarter-sawn white oak reclining chair with pegged mortise joinery.",
      price: 1250,
      currency: "USD",
      dimensions: { width: 31, height: 39, depth: 34, unit: "IN" },
      conditionGrade: "VERY_GOOD",
      periodEra: "Arts & Crafts (1880-1920)",
      mediaUrls: ["https://images.salvagehub.example/morris-chair.jpg"],
      syncStatus: "DRAFT",
    });

    // Invalid jump DRAFT -> SYNCED is rejected
    await expect(repo.transitionSyncStatus(listing.id, "SYNCED")).rejects.toThrow(
      InvalidSyncStateTransitionError,
    );

    const ready = await repo.transitionSyncStatus(listing.id, "READY");
    expect(ready.syncStatus).toBe("READY");

    const syncing = await repo.transitionSyncStatus(listing.id, "SYNCING");
    expect(syncing.syncStatus).toBe("SYNCING");

    const failedEvent = await repo.recordSyncEvent({
      listingId: listing.id,
      catalogVersion: "V3",
      status: "FAILED",
      httpStatus: 429,
      retryCount: 2,
      errorMessage: "Too Many Requests",
    });
    expect(failedEvent.httpStatus).toBe(429);

    const failed = await repo.transitionSyncStatus(listing.id, "FAILED");
    expect(failed.syncStatus).toBe("FAILED");

    await repo.transitionSyncStatus(listing.id, "SYNCING");
    const synced = await repo.updateSyncStatus(listing.id, "SYNCED", "wix-prod-morris-001");
    expect(synced.syncStatus).toBe("SYNCED");
    expect(synced.wixProductId).toBe("wix-prod-morris-001");
    expect(synced.lastSyncedAt).not.toBeNull();

    await repo.recordSyncEvent({
      listingId: listing.id,
      catalogVersion: "V3",
      status: "SUCCESS",
      httpStatus: 200,
      retryCount: 0,
      errorMessage: null,
    });

    const events = await repo.listSyncEvents(listing.id);
    expect(events).toHaveLength(2);
    expect(events[0]?.status).toBe("SUCCESS");
    expect(events[1]?.status).toBe("FAILED");

    // Non-existent listing raises ListingNotFoundError
    await expect(
      repo.transitionSyncStatus("99999999-9999-4999-8999-999999999999", "READY"),
    ).rejects.toThrow(ListingNotFoundError);

    // Deleting listing cascades to sync_events
    await repo.deleteById(listing.id);
    expect(await repo.listSyncEvents(listing.id)).toEqual([]);
  });

  it("runs seedDatabase idempotently across multiple sync states without duplicating rows", async () => {
    const first = await seedDatabase(client.db);
    expect(first.listingsUpserted).toBe(SEED_LISTINGS.length);

    const second = await seedDatabase(client.db);
    expect(second.listingsUpserted).toBe(SEED_LISTINGS.length);
    expect(second.syncEventsInserted).toBe(0);

    for (const expected of SEED_LISTINGS) {
      const found = await client.db.select().from(listings).where(eq(listings.sku, expected.sku));
      expect(found).toHaveLength(1);
    }

    const syncedListings = await repo.list({ syncStatus: "SYNCED" });
    expect(syncedListings.length).toBeGreaterThanOrEqual(2);
  });
});
```

- [ ] **Step 2: Format and run `@salvage/db` integration tests**

Run:

```bash
pnpm exec prettier --write packages/db/src/db.integration.test.ts
pnpm --filter @salvage/db test
```

Expected: `db.integration.test.ts` (`4/4` tests), `repository.test.ts` (`4/4` tests), and `index.test.ts` (`1/1` test) all PASS against local PostgreSQL.

- [ ] **Step 3: Commit**

```bash
git add packages/db/src/db.integration.test.ts
git commit -m "test(db): add PostgreSQL integration tests for migrations, constraints, and seeds (#6)"
```

---

### Task 5: ADR 0007 (Drizzle ORM + PostgreSQL), Drift Guard Update & Full Verification Gate

**Files:**

- Create: `docs/adr/0007-drizzle-orm-and-postgres-persistence-layer.md`
- Modify: `docs/adr/README.md`
- Modify: `scripts/lib/adr-drift.mjs`
- Modify: `scripts/__tests__/adr-drift.test.ts`

**Interfaces:**

- Consumes: `docs/adr/` format rules and `scripts/lib/adr-drift.mjs` (Issue #15); `packages/db/drizzle/` and `packages/db/package.json` (Tasks 1–4).
- Produces: ADR 0007, updated `docs/adr/README.md`, `[ADR-0007]` drift check (`checksRun === 7`), and fully verified monorepo ready for PR.

- [ ] **Step 1: Create `docs/adr/0007-drizzle-orm-and-postgres-persistence-layer.md` and update `docs/adr/README.md`**

Create `docs/adr/0007-drizzle-orm-and-postgres-persistence-layer.md`:

```markdown
# 0007 — Drizzle ORM + pg persistence layer with versioned SQL migrations

- **Date:** 2026-12-10
- **Status:** Accepted

## Context

Issue #6 requires a PostgreSQL persistence layer in `packages/db` supporting `listings` and `sync_events`, versioned idempotent migrations, typed repository functions, and deterministic seed fixtures. The repository must also run cleanly inside offline ephemeral sandboxes (ADR-0002) and GitHub Actions CI where `pnpm run setup` invokes `pnpm --filter @salvage/db migrate` and `seed` prior to `pnpm run build`.

## Decision

Adopt Drizzle ORM (`drizzle-orm` + `drizzle-kit`) over `pg` (`node-postgres`) in `packages/db` instead of Prisma. Define PostgreSQL enums and tables (`listings` with unique `sku`, `sync_events` with cascade foreign key and `(listing_id, created_at)` index) in `packages/db/src/schema.ts`, check in versioned SQL migrations under `packages/db/drizzle/`, and apply them programmatically via Drizzle's `migrate()` (`packages/db/src/migrate.ts`). Map all repository rows through `@salvage/types` schemas (`ListingSchema`, `SyncEventSchema`), enforce explicit `ALLOWED_SYNC_TRANSITIONS`, and translate PostgreSQL `23505` violations into `DuplicateSkuError`. Configure `packages/db/package.json` `migrate` and `seed` scripts to run `pnpm --filter @salvage/db... build` before invoking compiled `dist/migrate-cli.js` and `dist/seed-cli.js` so clean-checkout bootstrapping works without a separate pre-build step.

## Consequences

- Zero native query-engine binary downloads are required during install or build, keeping Windows local development, Linux CI, and air-gapped sandboxes deterministic.
- Migrations and seed fixtures (`SEED_LISTINGS`, `SEED_SYNC_EVENTS`) are strictly idempotent and verified automatically by PostgreSQL integration tests in `packages/db/src/db.integration.test.ts`.
- Schema changes require running `pnpm --filter @salvage/db db:generate` to emit a new SQL migration under `packages/db/drizzle/` and formatting generated metadata JSON with Prettier.
```

Append the `0007` row to `docs/adr/README.md` Decision Index table:

```markdown
| [0007](./0007-drizzle-orm-and-postgres-persistence-layer.md) | Drizzle ORM + pg persistence layer with versioned SQL migrations | 2026-12-10 | Accepted |
```

And update line 20 of `docs/adr/README.md` from `ADR-0006` to `ADR-0007`.

- [ ] **Step 2: Add `[ADR-0007]` drift invariant in `scripts/lib/adr-drift.mjs` and update `scripts/__tests__/adr-drift.test.ts`**

In `scripts/lib/adr-drift.mjs` inside `checkArchitecturalDrift(rootDir)` (after the `ADR-0006` block), add:

```javascript
// ADR-0007: Drizzle ORM + pg persistence layer with versioned SQL migrations
checksRun += 1;
const dbPkgRaw = readChecked(rootDir, "packages/db/package.json", errors, "0007");
if (dbPkgRaw) {
  const dbPkg = JSON.parse(dbPkgRaw);
  if (!dbPkg.dependencies?.["drizzle-orm"] || !dbPkg.dependencies?.pg) {
    errors.push('[ADR-0007] packages/db/package.json must depend on "drizzle-orm" and "pg"');
  }
}
const drizzleJournal = readChecked(
  rootDir,
  "packages/db/drizzle/meta/_journal.json",
  errors,
  "0007",
);
if (drizzleJournal && !drizzleJournal.includes('"entries"')) {
  errors.push("[ADR-0007] packages/db/drizzle/meta/_journal.json must track versioned migrations");
}
```

Update `scripts/__tests__/adr-drift.test.ts`:

- `expect(result.adrCount).toBeGreaterThanOrEqual(7);`
- `expect(result.checksRun).toBe(7);`

- [ ] **Step 3: Format all Issue #6 files and run the full monorepo verification gate**

Run:

```bash
pnpm exec prettier --write docs/adr/0007-drizzle-orm-and-postgres-persistence-layer.md docs/adr/README.md scripts/lib/adr-drift.mjs scripts/__tests__/adr-drift.test.ts
pnpm run setup
pnpm run check:adr
pnpm run build
pnpm run typecheck
pnpm run lint
pnpm run test
```

Expected:

- `pnpm run setup`: boots/verifies PostgreSQL, runs `migrate` and `seed` idempotently (exit `0`)
- `pnpm run check:adr`: `[adr-drift] OK: 7 ADRs validated and 7 architectural invariant groups passed.` (exit `0`)
- `pnpm run build`: `7/7` workspaces compiled (exit `0`)
- `pnpm run typecheck`: `11/11` Turborepo tasks + `scripts/tsconfig.json` (exit `0`)
- `pnpm run lint`: `11/11` Turborepo tasks + `scripts/` (exit `0`)
- `pnpm run test`: all 7 workspaces (including `@salvage/db` unit + PostgreSQL integration tests) + `7/7` `infra` test files passing (exit `0`)

- [ ] **Step 4: Commit**

```bash
git add docs/adr/0007-drizzle-orm-and-postgres-persistence-layer.md docs/adr/README.md scripts/lib/adr-drift.mjs scripts/__tests__/adr-drift.test.ts
git commit -m "docs(adr): add ADR 0007 for Drizzle ORM persistence layer and drift check (#6)"
```
