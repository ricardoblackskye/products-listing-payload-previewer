# Local Dev & Sandbox Infrastructure (Issue #3) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Provide containerized local PostgreSQL, a documented `.env.example`, a single-command cross-platform bootstrap script (`pnpm setup`), and offline-by-default test guards so the monorepo boots and tests deterministically with zero outbound network calls and zero hardcoded credentials.

**Architecture:** Pin PostgreSQL `16.4-alpine` in root `docker-compose.yml` configured strictly from environment variables (supplied via `.env` copied from `.env.example`). Implement the bootstrap logic and test environment guards as modular, zero-dependency Node.js ESM modules under `scripts/lib/` with Vitest unit tests under `scripts/__tests__/`, wired into root `package.json`, `packages/db`, and every workspace's `vitest.config.ts`.

**Tech Stack:** Docker Compose, PostgreSQL `16.4-alpine`, Node.js 20+ ESM (`node:fs`, `node:net`, `node:child_process`, `node:url`), pnpm workspaces (`pnpm@12.28.0`), Turborepo, Vitest 4, ESLint 9, Prettier 3.

## Global Constraints

- From Issue #3: Add `docker-compose.yml` defining a pinned PostgreSQL service with healthchecks and persistent local volume.
- From Issue #3: Create `.env.example` documenting all required variables (`DATABASE_URL`, `WIX_API_KEY`, `WIX_SITE_ID`, `WIX_ACCOUNT_ID`, `WIX_API_BASE_URL`).
- From Issue #3: Add a root bootstrap script (`pnpm setup`) that copies `.env.example` if missing, waits for PostgreSQL readiness, applies migrations, and runs seeds.
- From Issue #3: Ensure test suites default to local PostgreSQL and `packages/wix-mock` without outbound network calls.
- From Issue #3 Acceptance Criteria: Fresh checkout boots local PostgreSQL and passes `pnpm build && pnpm test` with external network access disabled.
- From Issue #3 Acceptance Criteria: All secrets and environment settings are injected via environment variables with zero hardcoded credentials.
- From Issue #6 alignment: Root bootstrap invokes `pnpm --filter @salvage/db migrate` and `pnpm --filter @salvage/db seed`.
- Platform requirement: Must work cross-platform on Windows PowerShell and POSIX/Linux sandboxes without bash-only syntax or extra runtime dependencies.
- Git hygiene: Work on branch `feat/issue-3-local-dev-infra`; stage only files touched by each task (do not revert or overwrite unrelated local edits such as `README.md`).

---

## File Structure

| File                                                                | Responsibility                                                                                                                                                                               |
| ------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `docker-compose.yml`                                                | Pinned `postgres:16.4-alpine` service with `pg_isready` healthcheck, persistent `postgres_data` volume, and env-only credentials.                                                            |
| `.env.example`                                                      | Complete template documenting PostgreSQL and Wix environment variables with safe local-dev placeholders.                                                                                     |
| `scripts/lib/env.mjs`                                               | Pure ESM helpers to parse `.env` syntax, idempotently copy `.env.example` to `.env`, and load default env vars without overwriting injected values.                                          |
| `scripts/lib/network-guard.mjs`                                     | Loopback URL checker and `globalThis.fetch` wrapper that blocks non-localhost outbound HTTP(S) calls during test runs.                                                                       |
| `scripts/lib/postgres.mjs`                                          | `DATABASE_URL` host/port parser and TCP readiness polling helper (`waitForPostgres`) with injectable probe for deterministic testing.                                                        |
| `scripts/vitest.setup.mjs`                                          | Shared Vitest `setupFiles` entry point loading local `.env`/`.env.example` defaults and enabling the outbound network guard across all workspaces.                                           |
| `scripts/setup.mjs`                                                 | Executable CLI for `pnpm setup`: ensures `.env`, starts Docker PostgreSQL if not already reachable (unless `--skip-docker`), waits for readiness, and runs `@salvage/db` `migrate` + `seed`. |
| `scripts/__tests__/infra-config.test.ts`                            | Validates `docker-compose.yml` (pinned tag, healthcheck, named volume, no hardcoded credentials) and `.env.example` (all required variables documented).                                     |
| `scripts/__tests__/env.test.ts`                                     | Unit tests for `parseEnvContent`, `ensureEnvFile`, and `applyEnvDefaults`.                                                                                                                   |
| `scripts/__tests__/network-guard.test.ts`                           | Unit tests for `isLoopbackUrl` and `installOutboundNetworkGuard`.                                                                                                                            |
| `scripts/__tests__/postgres.test.ts`                                | Unit tests for `parsePostgresEndpoint` and `waitForPostgres`.                                                                                                                                |
| `packages/db/package.json`                                          | Adds placeholder idempotent `migrate` and `seed` scripts (to be replaced by ORM commands in Issue #6).                                                                                       |
| `package.json`                                                      | Adds `setup`, `db:up`, `db:down`, `db:migrate`, `db:seed`, `test:infra`, and extends `lint` and `test` to cover `scripts/`.                                                                  |
| `eslint.config.mjs`                                                 | Adds Node.js globals for `scripts/**/*.mjs` so ESLint 9 flat config lints scripts cleanly.                                                                                                   |
| `vitest.config.ts`                                                  | Registers the `infra` Vitest project (`scripts/__tests__/**/*.test.ts`) alongside `apps/*` and `packages/*`.                                                                                 |
| `apps/*/vitest.config.ts` & `packages/*/vitest.config.ts` (7 files) | Adds `setupFiles: ["../../scripts/vitest.setup.mjs"]` so every workspace enforces offline local-first test defaults.                                                                         |

---

### Task 1: Pinned PostgreSQL Docker Compose & Environment Template

**Files:**

- Create: `docker-compose.yml`
- Create: `.env.example`
- Modify: `vitest.config.ts`
- Test: `scripts/__tests__/infra-config.test.ts`

**Interfaces:**

- Consumes: Root `vitest.config.ts` workspace configuration.
- Produces:
  - `docker-compose.yml` exposing service `postgres` (`postgres:16.4-alpine`), named volume `postgres_data`, and `${POSTGRES_PORT:-5432}:5432`.
  - `.env.example` defining keys `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `POSTGRES_PORT`, `DATABASE_URL`, `WIX_API_KEY`, `WIX_SITE_ID`, `WIX_ACCOUNT_ID`, `WIX_API_BASE_URL`.
  - Vitest project named `"infra"` running `scripts/__tests__/**/*.test.ts`.

- [ ] **Step 1: Register the `infra` project in root `vitest.config.ts`**

Modify `vitest.config.ts`:

```ts
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: [
      "apps/*",
      "packages/*",
      {
        test: {
          name: "infra",
          include: ["scripts/__tests__/**/*.test.ts"],
        },
      },
    ],
  },
});
```

- [ ] **Step 2: Write the failing infrastructure config test**

Create `scripts/__tests__/infra-config.test.ts`:

```ts
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const ROOT_DIR = resolve(fileURLToPath(new URL("../..", import.meta.url)));

describe("local infrastructure config", () => {
  it("defines a pinned PostgreSQL service with healthcheck, volume, and env-injected credentials", () => {
    const composeContent = readFileSync(resolve(ROOT_DIR, "docker-compose.yml"), "utf8");

    expect(composeContent).toMatch(/image:\s*postgres:16\.4-alpine/);
    expect(composeContent).toMatch(/healthcheck:/);
    expect(composeContent).toMatch(/pg_isready/);
    expect(composeContent).toMatch(/postgres_data:\/var\/lib\/postgresql\/data/);
    expect(composeContent).toMatch(/volumes:\s*\n\s*postgres_data:/);
    expect(composeContent).toMatch(/POSTGRES_USER:\s*\$\{POSTGRES_USER:\?/);
    expect(composeContent).toMatch(/POSTGRES_PASSWORD:\s*\$\{POSTGRES_PASSWORD:\?/);
    expect(composeContent).toMatch(/POSTGRES_DB:\s*\$\{POSTGRES_DB:\?/);
  });

  it("documents all required environment variables in .env.example", () => {
    const envExample = readFileSync(resolve(ROOT_DIR, ".env.example"), "utf8");
    const requiredKeys = [
      "POSTGRES_USER",
      "POSTGRES_PASSWORD",
      "POSTGRES_DB",
      "POSTGRES_PORT",
      "DATABASE_URL",
      "WIX_API_KEY",
      "WIX_SITE_ID",
      "WIX_ACCOUNT_ID",
      "WIX_API_BASE_URL",
    ];

    for (const key of requiredKeys) {
      expect(envExample).toMatch(new RegExp(`^${key}=.+$`, "m"));
    }

    expect(envExample).toMatch(/^WIX_API_BASE_URL=http:\/\/(127\.0\.0\.1|localhost):/m);
    expect(envExample).toMatch(/^DATABASE_URL=postgresql:\/\//m);
  });
});
```

- [ ] **Step 3: Run test to verify it fails**

Run: `pnpm exec vitest run --project infra scripts/__tests__/infra-config.test.ts`
Expected: FAIL with `ENOENT: no such file or directory, open '.../docker-compose.yml'` and `ENOENT: no such file or directory, open '.../.env.example'`.

- [ ] **Step 4: Create `docker-compose.yml` and `.env.example`**

Create `docker-compose.yml`:

```yaml
services:
  postgres:
    image: postgres:16.4-alpine
    container_name: salvage-hub-postgres
    restart: unless-stopped
    environment:
      POSTGRES_USER: ${POSTGRES_USER:?POSTGRES_USER is required in .env}
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:?POSTGRES_PASSWORD is required in .env}
      POSTGRES_DB: ${POSTGRES_DB:?POSTGRES_DB is required in .env}
    ports:
      - "${POSTGRES_PORT:-5432}:5432"
    volumes:
      - postgres_data:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U $$POSTGRES_USER -d $$POSTGRES_DB"]
      interval: 5s
      timeout: 5s
      retries: 10
      start_period: 5s

volumes:
  postgres_data:
```

Create `.env.example`:

```dotenv
# Local PostgreSQL container settings (used by docker-compose.yml)
POSTGRES_USER=salvage
POSTGRES_PASSWORD=salvage_local_dev_password
POSTGRES_DB=salvage_hub
POSTGRES_PORT=5432

# Application database connection string (local PostgreSQL)
DATABASE_URL=postgresql://salvage:salvage_local_dev_password@127.0.0.1:5432/salvage_hub?schema=public

# Wix Stores API credentials (local mock defaults for offline development and tests)
WIX_API_KEY=local-mock-wix-api-key
WIX_SITE_ID=local-mock-site-id
WIX_ACCOUNT_ID=local-mock-account-id
WIX_API_BASE_URL=http://127.0.0.1:4010
```

- [ ] **Step 5: Run test and validate Compose syntax**

Run: `pnpm exec vitest run --project infra scripts/__tests__/infra-config.test.ts`
Expected: PASS (`2 passed`).

Run: `docker compose --env-file .env.example config --quiet`
Expected: Exit code `0` with no errors.

- [ ] **Step 6: Commit**

```bash
git add docker-compose.yml .env.example vitest.config.ts scripts/__tests__/infra-config.test.ts
git commit -m "chore(infra): add pinned PostgreSQL docker-compose and .env.example (#3)"
```

---

### Task 2: Environment File Loader & Idempotent `.env` Provisioner

**Files:**

- Create: `scripts/lib/env.mjs`
- Test: `scripts/__tests__/env.test.ts`

**Interfaces:**

- Consumes: `.env.example` format from Task 1.
- Produces:
  - `parseEnvContent(content: string): Record<string, string>`
  - `ensureEnvFile(rootDir: string): { created: boolean; envPath: string }`
  - `applyEnvDefaults(rootDir: string, targetEnv?: Record<string, string | undefined>): Record<string, string>`

- [ ] **Step 1: Write the failing unit tests for `scripts/lib/env.mjs`**

Create `scripts/__tests__/env.test.ts`:

```ts
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { applyEnvDefaults, ensureEnvFile, parseEnvContent } from "../lib/env.mjs";

const tempDirs: string[] = [];

function createTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "salvage-env-test-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe("scripts/lib/env.mjs", () => {
  it("parses key-value lines while ignoring comments, blank lines, and matching quotes", () => {
    const parsed = parseEnvContent(
      [
        "# comment line",
        "",
        "POSTGRES_USER=salvage",
        'DATABASE_URL="postgresql://salvage:pass@127.0.0.1:5432/salvage_hub?schema=public"',
        "WIX_API_KEY='local-mock-key'",
        "INLINE_EQUALS=a=b=c",
      ].join("\n"),
    );

    expect(parsed).toEqual({
      POSTGRES_USER: "salvage",
      DATABASE_URL: "postgresql://salvage:pass@127.0.0.1:5432/salvage_hub?schema=public",
      WIX_API_KEY: "local-mock-key",
      INLINE_EQUALS: "a=b=c",
    });
  });

  it("copies .env.example to .env when missing and does not overwrite an existing .env", () => {
    const dir = createTempDir();
    writeFileSync(join(dir, ".env.example"), "DATABASE_URL=postgresql://example\n", "utf8");

    const first = ensureEnvFile(dir);
    expect(first.created).toBe(true);
    expect(readFileSync(first.envPath, "utf8")).toBe("DATABASE_URL=postgresql://example\n");

    writeFileSync(first.envPath, "DATABASE_URL=postgresql://custom\n", "utf8");
    const second = ensureEnvFile(dir);
    expect(second.created).toBe(false);
    expect(readFileSync(second.envPath, "utf8")).toBe("DATABASE_URL=postgresql://custom\n");
  });

  it("loads defaults from .env or falls back to .env.example without overwriting injected variables", () => {
    const dir = createTempDir();
    writeFileSync(
      join(dir, ".env.example"),
      "DATABASE_URL=postgresql://from-example\nWIX_API_BASE_URL=http://127.0.0.1:4010\n",
      "utf8",
    );

    const targetEnv: Record<string, string | undefined> = {
      DATABASE_URL: "postgresql://injected-by-ci",
      WIX_API_BASE_URL: undefined,
    };

    const applied = applyEnvDefaults(dir, targetEnv);
    expect(targetEnv.DATABASE_URL).toBe("postgresql://injected-by-ci");
    expect(targetEnv.WIX_API_BASE_URL).toBe("http://127.0.0.1:4010");
    expect(applied).toEqual({ WIX_API_BASE_URL: "http://127.0.0.1:4010" });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm exec vitest run --project infra scripts/__tests__/env.test.ts`
Expected: FAIL with module resolution error (`Failed to resolve import "../lib/env.mjs"`).

- [ ] **Step 3: Implement `scripts/lib/env.mjs`**

Create `scripts/lib/env.mjs`:

```javascript
import { copyFileSync, existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Parse .env file content into key/value pairs.
 * @param {string} content
 * @returns {Record<string, string>}
 */
export function parseEnvContent(content) {
  /** @type {Record<string, string>} */
  const result = {};

  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) {
      continue;
    }

    const eqIndex = line.indexOf("=");
    if (eqIndex <= 0) {
      continue;
    }

    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();

    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    result[key] = value;
  }

  return result;
}

/**
 * Copy .env.example to .env if .env does not already exist.
 * @param {string} rootDir
 * @returns {{ created: boolean; envPath: string }}
 */
export function ensureEnvFile(rootDir) {
  const envPath = resolve(rootDir, ".env");
  const examplePath = resolve(rootDir, ".env.example");

  if (existsSync(envPath)) {
    return { created: false, envPath };
  }

  if (!existsSync(examplePath)) {
    throw new Error(`Missing .env.example at ${examplePath}`);
  }

  copyFileSync(examplePath, envPath);
  return { created: true, envPath };
}

/**
 * Apply defaults from .env (falling back to .env.example) into targetEnv
 * without overwriting already-populated environment variables.
 * @param {string} rootDir
 * @param {Record<string, string | undefined>} [targetEnv]
 * @returns {Record<string, string>}
 */
export function applyEnvDefaults(rootDir, targetEnv = process.env) {
  const envPath = resolve(rootDir, ".env");
  const examplePath = resolve(rootDir, ".env.example");
  const sourcePath = existsSync(envPath) ? envPath : existsSync(examplePath) ? examplePath : null;

  /** @type {Record<string, string>} */
  const applied = {};
  if (!sourcePath) {
    return applied;
  }

  const parsed = parseEnvContent(readFileSync(sourcePath, "utf8"));
  for (const [key, value] of Object.entries(parsed)) {
    if (targetEnv[key] === undefined || targetEnv[key] === "") {
      targetEnv[key] = value;
      applied[key] = value;
    }
  }

  return applied;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm exec vitest run --project infra scripts/__tests__/env.test.ts`
Expected: PASS (`3 passed`).

- [ ] **Step 5: Commit**

```bash
git add scripts/lib/env.mjs scripts/__tests__/env.test.ts
git commit -m "feat(infra): add env file parser and idempotent .env provisioner (#3)"
```

---

### Task 3: Offline-First Outbound Network Guard & Shared Vitest Setup

**Files:**

- Create: `scripts/lib/network-guard.mjs`
- Create: `scripts/vitest.setup.mjs`
- Test: `scripts/__tests__/network-guard.test.ts`
- Modify: `packages/types/vitest.config.ts`
- Modify: `packages/db/vitest.config.ts`
- Modify: `packages/wix-mock/vitest.config.ts`
- Modify: `packages/wix-client/vitest.config.ts`
- Modify: `packages/ui/vitest.config.ts`
- Modify: `apps/storefront/vitest.config.ts`
- Modify: `apps/dealer-portal/vitest.config.ts`

**Interfaces:**

- Consumes: `applyEnvDefaults(rootDir, targetEnv)` from `scripts/lib/env.mjs` (Task 2).
- Produces:
  - `isLoopbackUrl(input: string | URL | Request): boolean`
  - `installOutboundNetworkGuard(target?: { fetch?: typeof fetch }): () => void`
  - `scripts/vitest.setup.mjs` executed automatically by every workspace's `vitest.config.ts`.

- [ ] **Step 1: Write the failing unit tests for `scripts/lib/network-guard.mjs`**

Create `scripts/__tests__/network-guard.test.ts`:

```ts
import { describe, expect, it, vi } from "vitest";
import { installOutboundNetworkGuard, isLoopbackUrl } from "../lib/network-guard.mjs";

describe("scripts/lib/network-guard.mjs", () => {
  it("recognizes localhost and loopback URLs as local", () => {
    expect(isLoopbackUrl("http://127.0.0.1:4010/stores/v3/products")).toBe(true);
    expect(isLoopbackUrl("http://localhost:3000/api/health")).toBe(true);
    expect(isLoopbackUrl("http://[::1]:4010/health")).toBe(true);
    expect(isLoopbackUrl(new URL("http://sub.localhost:4010/items"))).toBe(true);
  });

  it("rejects external hostnames as non-loopback", () => {
    expect(isLoopbackUrl("https://www.wixapis.com/stores/v3/products")).toBe(false);
    expect(isLoopbackUrl("https://example.com")).toBe(false);
    expect(isLoopbackUrl("http://192.168.1.50:4010")).toBe(false);
  });

  it("blocks outbound fetch calls while allowing loopback requests and restores cleanly", async () => {
    const mockFetch = vi.fn(async () => new Response("ok", { status: 200 }));
    const target = { fetch: mockFetch as unknown as typeof fetch };

    const restore = installOutboundNetworkGuard(target);

    await expect(target.fetch("https://www.wixapis.com/stores/v3/products")).rejects.toThrow(
      /Outbound network call blocked in test mode/,
    );
    expect(mockFetch).not.toHaveBeenCalled();

    const response = await target.fetch("http://127.0.0.1:4010/health");
    expect(response.status).toBe(200);
    expect(mockFetch).toHaveBeenCalledTimes(1);

    restore();
    expect(target.fetch).toBe(mockFetch);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm exec vitest run --project infra scripts/__tests__/network-guard.test.ts`
Expected: FAIL with module resolution error (`Failed to resolve import "../lib/network-guard.mjs"`).

- [ ] **Step 3: Implement `scripts/lib/network-guard.mjs` and `scripts/vitest.setup.mjs`**

Create `scripts/lib/network-guard.mjs`:

```javascript
const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

/**
 * Determine whether a fetch input targets a local loopback host.
 * @param {string | URL | Request} input
 * @returns {boolean}
 */
export function isLoopbackUrl(input) {
  const rawUrl =
    typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;

  try {
    const parsed = new URL(rawUrl);
    const hostname = parsed.hostname.toLowerCase();
    return LOOPBACK_HOSTS.has(hostname) || hostname.endsWith(".localhost");
  } catch {
    return false;
  }
}

/**
 * Wrap target.fetch to block non-loopback outbound HTTP(S) calls during tests.
 * @param {{ fetch?: typeof fetch }} [target]
 * @returns {() => void}
 */
export function installOutboundNetworkGuard(target = globalThis) {
  const originalFetch = target.fetch;
  if (typeof originalFetch !== "function") {
    return () => {};
  }

  /** @type {typeof fetch} */
  const guardedFetch = (input, init) => {
    if (!isLoopbackUrl(input)) {
      const label =
        typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      return Promise.reject(
        new Error(
          `Outbound network call blocked in test mode: ${label}. Use local PostgreSQL or @salvage/wix-mock.`,
        ),
      );
    }

    return originalFetch.call(target, input, init);
  };

  target.fetch = guardedFetch;

  return () => {
    target.fetch = originalFetch;
  };
}
```

Create `scripts/vitest.setup.mjs`:

```javascript
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { applyEnvDefaults } from "./lib/env.mjs";
import { installOutboundNetworkGuard, isLoopbackUrl } from "./lib/network-guard.mjs";

const ROOT_DIR = resolve(fileURLToPath(new URL("..", import.meta.url)));

applyEnvDefaults(ROOT_DIR, process.env);

if (process.env.ALLOW_OUTBOUND_NETWORK !== "1") {
  if (process.env.WIX_API_BASE_URL && !isLoopbackUrl(process.env.WIX_API_BASE_URL)) {
    throw new Error(
      `WIX_API_BASE_URL must target localhost/@salvage/wix-mock during tests (got: ${process.env.WIX_API_BASE_URL}).`,
    );
  }

  installOutboundNetworkGuard(globalThis);
}
```

- [ ] **Step 4: Wire `setupFiles: ["../../scripts/vitest.setup.mjs"]` into all 7 workspace `vitest.config.ts` files**

Update each of the 7 workspace `vitest.config.ts` files (`packages/types`, `packages/db`, `packages/wix-mock`, `packages/wix-client`, `packages/ui`, `apps/storefront`, `apps/dealer-portal`) keeping each workspace's exact `name`:

`packages/types/vitest.config.ts`:

```ts
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    name: "@salvage/types",
    include: ["src/**/*.test.ts"],
    setupFiles: ["../../scripts/vitest.setup.mjs"],
  },
});
```

`packages/db/vitest.config.ts`:

```ts
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    name: "@salvage/db",
    include: ["src/**/*.test.ts"],
    setupFiles: ["../../scripts/vitest.setup.mjs"],
  },
});
```

`packages/wix-mock/vitest.config.ts`:

```ts
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    name: "@salvage/wix-mock",
    include: ["src/**/*.test.ts"],
    setupFiles: ["../../scripts/vitest.setup.mjs"],
  },
});
```

`packages/wix-client/vitest.config.ts`:

```ts
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    name: "@salvage/wix-client",
    include: ["src/**/*.test.ts"],
    setupFiles: ["../../scripts/vitest.setup.mjs"],
  },
});
```

`packages/ui/vitest.config.ts`:

```ts
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    name: "@salvage/ui",
    include: ["src/**/*.test.ts"],
    setupFiles: ["../../scripts/vitest.setup.mjs"],
  },
});
```

`apps/storefront/vitest.config.ts`:

```ts
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    name: "@salvage/storefront",
    include: ["src/**/*.test.ts"],
    setupFiles: ["../../scripts/vitest.setup.mjs"],
  },
});
```

`apps/dealer-portal/vitest.config.ts`:

```ts
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    name: "@salvage/dealer-portal",
    include: ["src/**/*.test.ts"],
    setupFiles: ["../../scripts/vitest.setup.mjs"],
  },
});
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `pnpm exec vitest run`
Expected: PASS across all 7 workspace projects plus `infra` (`network-guard.test.ts`, `env.test.ts`, `infra-config.test.ts`).

- [ ] **Step 6: Commit**

```bash
git add scripts/lib/network-guard.mjs scripts/vitest.setup.mjs scripts/__tests__/network-guard.test.ts packages/types/vitest.config.ts packages/db/vitest.config.ts packages/wix-mock/vitest.config.ts packages/wix-client/vitest.config.ts packages/ui/vitest.config.ts apps/storefront/vitest.config.ts apps/dealer-portal/vitest.config.ts
git commit -m "feat(infra): enforce offline loopback test defaults across workspaces (#3)"
```

---

### Task 4: PostgreSQL Readiness Poller & Root Bootstrap Script (`pnpm setup`)

**Files:**

- Create: `scripts/lib/postgres.mjs`
- Create: `scripts/setup.mjs`
- Test: `scripts/__tests__/postgres.test.ts`
- Modify: `packages/db/package.json`

**Interfaces:**

- Consumes:
  - `ensureEnvFile(rootDir)` and `applyEnvDefaults(rootDir, targetEnv)` from `scripts/lib/env.mjs` (Task 2).
  - `@salvage/db` workspace scripts `migrate` and `seed`.
- Produces:
  - `parsePostgresEndpoint(databaseUrl: string): { host: string; port: number }`
  - `checkTcpPort(host: string, port: number, timeoutMs?: number): Promise<boolean>`
  - `waitForPostgres(options: { host: string; port: number; timeoutMs?: number; intervalMs?: number; probe?: (host: string, port: number) => Promise<boolean> }): Promise<void>`
  - Executable root script `scripts/setup.mjs` supporting `--skip-docker` and `SKIP_DOCKER=1`.

- [ ] **Step 1: Write the failing unit tests for `scripts/lib/postgres.mjs`**

Create `scripts/__tests__/postgres.test.ts`:

```ts
import { describe, expect, it, vi } from "vitest";
import { parsePostgresEndpoint, waitForPostgres } from "../lib/postgres.mjs";

describe("scripts/lib/postgres.mjs", () => {
  it("parses host and port from DATABASE_URL with default port 5432", () => {
    expect(parsePostgresEndpoint("postgresql://salvage:pw@127.0.0.1:5433/salvage_hub")).toEqual({
      host: "127.0.0.1",
      port: 5433,
    });

    expect(parsePostgresEndpoint("postgresql://salvage:pw@localhost/salvage_hub")).toEqual({
      host: "localhost",
      port: 5432,
    });
  });

  it("throws a descriptive error for invalid DATABASE_URL values", () => {
    expect(() => parsePostgresEndpoint("not-a-valid-url")).toThrow(/Invalid DATABASE_URL/);
  });

  it("polls until PostgreSQL becomes reachable", async () => {
    let attempts = 0;
    const probe = vi.fn(async () => {
      attempts += 1;
      return attempts >= 3;
    });

    await waitForPostgres({
      host: "127.0.0.1",
      port: 5432,
      timeoutMs: 500,
      intervalMs: 10,
      probe,
    });

    expect(probe).toHaveBeenCalledTimes(3);
  });

  it("rejects with an actionable error when PostgreSQL does not become ready before timeout", async () => {
    const probe = vi.fn(async () => false);

    await expect(
      waitForPostgres({
        host: "127.0.0.1",
        port: 5432,
        timeoutMs: 40,
        intervalMs: 10,
        probe,
      }),
    ).rejects.toThrow(/Timed out waiting for PostgreSQL at 127\.0\.0\.1:5432/);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm exec vitest run --project infra scripts/__tests__/postgres.test.ts`
Expected: FAIL with module resolution error (`Failed to resolve import "../lib/postgres.mjs"`).

- [ ] **Step 3: Implement `scripts/lib/postgres.mjs`, `scripts/setup.mjs`, and placeholder `@salvage/db` hooks**

Create `scripts/lib/postgres.mjs`:

```javascript
import net from "node:net";

/**
 * Extract host and port from a PostgreSQL connection string.
 * @param {string} databaseUrl
 * @returns {{ host: string; port: number }}
 */
export function parsePostgresEndpoint(databaseUrl) {
  let parsed;
  try {
    parsed = new URL(databaseUrl);
  } catch {
    throw new Error(`Invalid DATABASE_URL: "${databaseUrl}"`);
  }

  if (!parsed.hostname) {
    throw new Error(`Invalid DATABASE_URL (missing host): "${databaseUrl}"`);
  }

  const port = parsed.port ? Number.parseInt(parsed.port, 10) : 5432;
  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    throw new Error(`Invalid DATABASE_URL (invalid port): "${databaseUrl}"`);
  }

  return { host: parsed.hostname, port };
}

/**
 * Attempt a single TCP connection to host:port.
 * @param {string} host
 * @param {number} port
 * @param {number} [timeoutMs]
 * @returns {Promise<boolean>}
 */
export function checkTcpPort(host, port, timeoutMs = 1000) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port });

    const finish = (reachable) => {
      socket.removeAllListeners();
      socket.destroy();
      resolve(reachable);
    };

    socket.setTimeout(timeoutMs);
    socket.once("connect", () => finish(true));
    socket.once("timeout", () => finish(false));
    socket.once("error", () => finish(false));
  });
}

/**
 * Wait until PostgreSQL accepts TCP connections or throw on timeout.
 * @param {{
 *   host: string;
 *   port: number;
 *   timeoutMs?: number;
 *   intervalMs?: number;
 *   probe?: (host: string, port: number) => Promise<boolean>;
 * }} options
 * @returns {Promise<void>}
 */
export async function waitForPostgres({
  host,
  port,
  timeoutMs = 30_000,
  intervalMs = 500,
  probe = checkTcpPort,
}) {
  const deadline = Date.now() + timeoutMs;

  while (Date.now() <= deadline) {
    if (await probe(host, port)) {
      return;
    }

    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }

  throw new Error(
    `Timed out waiting for PostgreSQL at ${host}:${port} after ${timeoutMs}ms. Run "pnpm db:up" or verify Docker is running.`,
  );
}
```

Create `scripts/setup.mjs`:

```javascript
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { applyEnvDefaults, ensureEnvFile } from "./lib/env.mjs";
import { checkTcpPort, parsePostgresEndpoint, waitForPostgres } from "./lib/postgres.mjs";

const ROOT_DIR = resolve(fileURLToPath(new URL("..", import.meta.url)));

/**
 * Run a child command synchronously with inherited stdio.
 * @param {string} command
 * @param {string[]} args
 */
function runOrThrow(command, args) {
  const result = spawnSync(command, args, {
    cwd: ROOT_DIR,
    stdio: "inherit",
    shell: process.platform === "win32",
    env: process.env,
  });

  if (result.error) {
    throw result.error;
  }

  if (result.status !== 0) {
    throw new Error(`Command failed (${result.status}): ${command} ${args.join(" ")}`);
  }
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const skipDocker = args.has("--skip-docker") || process.env.SKIP_DOCKER === "1";

  const { created, envPath } = ensureEnvFile(ROOT_DIR);
  console.log(
    created ? `[setup] Created ${envPath} from .env.example` : `[setup] Using existing ${envPath}`,
  );

  applyEnvDefaults(ROOT_DIR, process.env);

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is not set. Check .env or .env.example.");
  }

  const { host, port } = parsePostgresEndpoint(databaseUrl);
  const alreadyReachable = await checkTcpPort(host, port, 1000);

  if (!alreadyReachable && !skipDocker) {
    console.log(
      `[setup] PostgreSQL not reachable at ${host}:${port}; starting docker compose postgres...`,
    );
    runOrThrow("docker", ["compose", "up", "-d", "postgres"]);
  }

  console.log(`[setup] Waiting for PostgreSQL at ${host}:${port}...`);
  await waitForPostgres({ host, port, timeoutMs: 30_000, intervalMs: 500 });
  console.log(`[setup] PostgreSQL is ready at ${host}:${port}`);

  console.log("[setup] Running @salvage/db migrations...");
  runOrThrow("pnpm", ["--filter", "@salvage/db", "migrate"]);

  console.log("[setup] Running @salvage/db seeds...");
  runOrThrow("pnpm", ["--filter", "@salvage/db", "seed"]);

  console.log("[setup] Environment bootstrap complete.");
}

main().catch((error) => {
  console.error(`[setup] Failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
```

Update `packages/db/package.json` to add placeholder `migrate` and `seed` scripts:

```json
{
  "name": "@salvage/db",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "main": "./dist/index.js",
  "types": "./dist/index.d.ts",
  "exports": {
    ".": {
      "types": "./dist/index.d.ts",
      "import": "./dist/index.js"
    }
  },
  "dependencies": {
    "@salvage/types": "workspace:*"
  },
  "scripts": {
    "build": "tsc -p tsconfig.build.json",
    "dev": "tsc -w -p tsconfig.build.json",
    "lint": "eslint .",
    "typecheck": "tsc --noEmit -p tsconfig.json",
    "test": "vitest run",
    "migrate": "node -e \"console.log('[db] No migrations configured yet (scheduled for Issue #6).')\"",
    "seed": "node -e \"console.log('[db] No seed fixtures configured yet (scheduled for Issue #6).')\"",
    "clean": "node -e \"require('node:fs').rmSync('dist', { recursive: true, force: true })\""
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm exec vitest run --project infra scripts/__tests__/postgres.test.ts`
Expected: PASS (`4 passed`).

- [ ] **Step 5: Commit**

```bash
git add scripts/lib/postgres.mjs scripts/setup.mjs scripts/__tests__/postgres.test.ts packages/db/package.json
git commit -m "feat(infra): add PostgreSQL readiness poller and root setup script (#3)"
```

---

### Task 5: Root Package Scripts, ESLint Node Globals & Full End-to-End Verification

**Files:**

- Modify: `package.json`
- Modify: `eslint.config.mjs`

**Interfaces:**

- Consumes: `scripts/setup.mjs`, `docker-compose.yml`, `packages/db` (`migrate`, `seed`), and Vitest `infra` project from Tasks 1–4.
- Produces:
  - Root scripts: `setup`, `db:up`, `db:down`, `db:migrate`, `db:seed`, `test:infra`.
  - Updated root `lint` and `test` scripts covering both Turborepo workspaces and `scripts/`.

- [ ] **Step 1: Update root `package.json` scripts**

Modify `package.json`:

```json
{
  "name": "products-listing-payload-previewer",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "description": "Salvage Hub Storefront & Wix Ingestion Monorepo",
  "packageManager": "pnpm@12.28.0",
  "engines": {
    "node": ">=20"
  },
  "scripts": {
    "setup": "node scripts/setup.mjs",
    "db:up": "docker compose up -d postgres",
    "db:down": "docker compose down",
    "db:migrate": "pnpm --filter @salvage/db migrate",
    "db:seed": "pnpm --filter @salvage/db seed",
    "build": "turbo run build",
    "dev": "turbo run dev",
    "lint": "turbo run lint && eslint scripts eslint.config.mjs vitest.config.ts",
    "typecheck": "turbo run typecheck",
    "test": "turbo run test && vitest run --project infra",
    "test:infra": "vitest run --project infra",
    "format": "prettier --write \"**/*.{ts,tsx,js,jsx,mjs,cjs,json,md,yaml,yml}\"",
    "format:check": "prettier --check \"**/*.{ts,tsx,js,jsx,mjs,cjs,json,md,yaml,yml}\"",
    "clean": "turbo run clean"
  },
  "devDependencies": {
    "@eslint/js": "^9.39.2",
    "eslint": "^9.39.2",
    "eslint-config-prettier": "^10.1.8",
    "prettier": "^3.7.4",
    "turbo": "^2.7.2",
    "typescript": "^5.9.3",
    "typescript-eslint": "^8.50.0",
    "vitest": "^4.0.16"
  }
}
```

- [ ] **Step 2: Configure Node.js globals for `scripts/**/*.mjs` in `eslint.config.mjs`**

Modify `eslint.config.mjs`:

```javascript
import js from "@eslint/js";
import eslintConfigPrettier from "eslint-config-prettier";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: [
      "**/node_modules/**",
      "**/dist/**",
      "**/.next/**",
      "**/.turbo/**",
      "**/coverage/**",
      "**/playwright-report/**",
      "**/test-results/**",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["scripts/**/*.mjs"],
    languageOptions: {
      globals: {
        console: "readonly",
        fetch: "readonly",
        globalThis: "readonly",
        process: "readonly",
        setTimeout: "readonly",
        URL: "readonly",
      },
    },
  },
  {
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "error",
        {
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
        },
      ],
    },
  },
  eslintConfigPrettier,
);
```

- [ ] **Step 3: Format and run full verification gates**

Run:

```bash
pnpm run format
pnpm run build
pnpm run typecheck
pnpm run lint
pnpm run test
pnpm run format:check
```

Expected:

- `pnpm run build`: Exit 0, `7 successful, 7 total`
- `pnpm run typecheck`: Exit 0, `11 successful, 11 total`
- `pnpm run lint`: Exit 0 across all 7 workspaces and `scripts/`
- `pnpm run test`: Exit 0 across all 7 workspaces + `infra` project (`12+` tests passing, 0 failures)
- `pnpm run format:check`: Exit 0 (`All matched files use Prettier code style!`)

- [ ] **Step 4: Verify local PostgreSQL bootstrap end-to-end (when Docker daemon is running)**

Run:

```bash
pnpm run setup
docker compose ps
```

Expected:

- `.env` is created from `.env.example` (if missing)
- `salvage-hub-postgres` starts and passes `pg_isready` healthcheck
- `@salvage/db` `migrate` and `seed` execute cleanly with exit code `0`

- [ ] **Step 5: Commit**

```bash
git add package.json eslint.config.mjs
git commit -m "chore(infra): wire root setup scripts and lint coverage (#3)"
```
