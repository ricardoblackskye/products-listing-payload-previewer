import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import {
  createDbClient,
  createListingRepository,
  type DbClientHandle,
  type ListingRepositoryContract,
} from "@salvage/db";
import { createWixClientFromEnv, type WixClient } from "@salvage/wix-client";

export interface DealerPortalServices {
  readonly repository: ListingRepositoryContract;
  readonly wixClient: WixClient;
}

const WIX_ENV_KEYS = [
  "WIX_API_KEY",
  "WIX_SITE_ID",
  "WIX_ACCOUNT_ID",
  "WIX_API_BASE_URL",
  "WIX_AUTH_SCHEME",
  "WIX_WIRE_FORMAT",
] as const;

const globalForDealerPortal = globalThis as typeof globalThis & {
  __salvageDealerPortalDb?: DbClientHandle;
  __salvageDealerPortalWixClient?: WixClient;
};

function parseEnvEntries(content: string): Record<string, string> {
  const entries: Record<string, string> = {};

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
      value.length >= 2 &&
      ((value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'")))
    ) {
      value = value.slice(1, -1);
    }

    entries[key] = value;
  }

  return entries;
}

function resolveMonorepoRoot(): string {
  let current = process.cwd();
  let firstEnvDir: string | undefined;

  for (let depth = 0; depth <= 6; depth += 1) {
    if (existsSync(resolve(current, "pnpm-workspace.yaml"))) {
      return current;
    }

    if (
      firstEnvDir === undefined &&
      (existsSync(resolve(current, ".env.local")) || existsSync(resolve(current, ".env")))
    ) {
      firstEnvDir = current;
    }

    const parent = dirname(current);
    if (parent === current) {
      break;
    }
    current = parent;
  }

  if (firstEnvDir !== undefined) {
    return firstEnvDir;
  }

  try {
    return resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..");
  } catch {
    return process.cwd();
  }
}

/**
 * Resolves Wix runtime environment variables for the dealer portal, filling any
 * unset WIX_* keys from monorepo root `.env.local` then `.env` outside test runs.
 */
export function resolveWixRuntimeEnv(
  env: Record<string, string | undefined> = process.env,
): Record<string, string | undefined> {
  if (env.VITEST === "true" || env.NODE_ENV === "test") {
    return env;
  }

  const resolved: Record<string, string | undefined> = { ...env };
  const hasMissingWixKey = WIX_ENV_KEYS.some((key) => {
    const value = resolved[key];
    return value === undefined || value.trim().length === 0;
  });

  if (!hasMissingWixKey) {
    return resolved;
  }

  const repoRoot = resolveMonorepoRoot();
  for (const filename of [".env.local", ".env"]) {
    const envPath = resolve(repoRoot, filename);
    if (!existsSync(envPath)) {
      continue;
    }

    const parsed = parseEnvEntries(readFileSync(envPath, "utf8"));
    for (const key of WIX_ENV_KEYS) {
      const current = resolved[key];
      const candidate = parsed[key];
      if ((current === undefined || current.trim().length === 0) && candidate?.trim()) {
        resolved[key] = candidate;
      }
    }
  }

  return resolved;
}

/**
 * Returns the HMR-safe singleton database client for the dealer portal.
 */
export function getDbClient(): DbClientHandle {
  if (!globalForDealerPortal.__salvageDealerPortalDb) {
    globalForDealerPortal.__salvageDealerPortalDb = createDbClient();
  }
  return globalForDealerPortal.__salvageDealerPortalDb;
}

/**
 * Returns a listing repository bound to the singleton database client.
 */
export function getListingRepository(): ListingRepositoryContract {
  return createListingRepository(getDbClient().db);
}

/**
 * Returns the HMR-safe singleton Wix client so catalog version caching persists across requests.
 */
export function getWixClient(): WixClient {
  if (!globalForDealerPortal.__salvageDealerPortalWixClient) {
    globalForDealerPortal.__salvageDealerPortalWixClient =
      createWixClientFromEnv(resolveWixRuntimeEnv());
  }
  return globalForDealerPortal.__salvageDealerPortalWixClient;
}

/**
 * Resolves the default server-side services used by dealer portal route handlers and actions.
 */
export function getDealerPortalServices(): DealerPortalServices {
  return {
    repository: getListingRepository(),
    wixClient: getWixClient(),
  };
}
