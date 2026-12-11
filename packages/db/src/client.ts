import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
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

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);

export function isLoopbackDatabaseHost(hostname: string): boolean {
  return LOOPBACK_HOSTS.has(hostname.trim().toLowerCase());
}

export type PoolSslConfig =
  | false
  | {
      readonly rejectUnauthorized: boolean;
      readonly ca?: string;
    }
  | undefined;

export function resolvePoolSslConfig(
  connectionString: string,
  env: Record<string, string | undefined> = process.env,
): PoolSslConfig {
  let parsed: URL;
  try {
    parsed = new URL(connectionString);
  } catch {
    return undefined;
  }

  const sslmode = parsed.searchParams.get("sslmode")?.trim().toLowerCase();
  if (sslmode === "disable") {
    return false;
  }

  if (isLoopbackDatabaseHost(parsed.hostname) && !sslmode) {
    return undefined;
  }

  const rootCertPath = env.PGSSLROOTCERT?.trim();
  const ca =
    rootCertPath && existsSync(rootCertPath) ? readFileSync(rootCertPath, "utf8") : undefined;

  let rejectUnauthorized: boolean;
  if (env.DATABASE_SSL_REJECT_UNAUTHORIZED === "false") {
    rejectUnauthorized = false;
  } else if (env.DATABASE_SSL_REJECT_UNAUTHORIZED === "true") {
    rejectUnauthorized = true;
  } else if (sslmode === "verify-ca" || sslmode === "verify-full" || ca !== undefined) {
    rejectUnauthorized = true;
  } else if (
    sslmode === "require" ||
    sslmode === "prefer" ||
    parsed.hostname.toLowerCase().endsWith(".pooler.supabase.com")
  ) {
    rejectUnauthorized = false;
  } else {
    rejectUnauthorized = true;
  }

  return {
    rejectUnauthorized,
    ...(ca !== undefined ? { ca } : {}),
  };
}

function stripSslModeParam(connectionString: string): string {
  try {
    const parsed = new URL(connectionString);
    if (!parsed.searchParams.has("sslmode")) {
      return connectionString;
    }
    parsed.searchParams.delete("sslmode");
    return parsed.toString();
  } catch {
    return connectionString;
  }
}

function readRootEnvKey(
  key: string,
  env: Record<string, string | undefined> = process.env,
): string | undefined {
  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
  const isTestEnv = env.VITEST === "true" || env.NODE_ENV === "test";
  const candidateFiles = isTestEnv
    ? [".env", ".env.example"]
    : [".env.local", ".env", ".env.example"];
  const pattern = new RegExp(`^${key}=(.+)$`, "m");

  for (const filename of candidateFiles) {
    const filePath = resolve(repoRoot, filename);
    if (!existsSync(filePath)) {
      continue;
    }
    const content = readFileSync(filePath, "utf8");
    const match = pattern.exec(content);
    const value = match?.[1]?.trim().replace(/^["']|["']$/g, "");
    if (value) {
      return value;
    }
  }
  return undefined;
}

export function resolveDatabaseUrl(
  connectionString?: string,
  env: Record<string, string | undefined> = process.env,
): string {
  const url = connectionString ?? env.DATABASE_URL ?? readRootEnvKey("DATABASE_URL", env);
  if (!url || url.trim().length === 0) {
    throw new Error(
      "DATABASE_URL is not configured. Copy .env.example to .env or inject DATABASE_URL via environment variables.",
    );
  }
  return url;
}

export function createDbClient(connectionString?: string): DbClientHandle {
  const rawUrl = resolveDatabaseUrl(connectionString);
  const effectiveEnv: Record<string, string | undefined> = {
    ...process.env,
    DATABASE_SSL_REJECT_UNAUTHORIZED:
      process.env.DATABASE_SSL_REJECT_UNAUTHORIZED ??
      readRootEnvKey("DATABASE_SSL_REJECT_UNAUTHORIZED", process.env),
    PGSSLROOTCERT: process.env.PGSSLROOTCERT ?? readRootEnvKey("PGSSLROOTCERT", process.env),
  };
  const ssl = resolvePoolSslConfig(rawUrl, effectiveEnv);
  const poolUrl = ssl !== undefined ? stripSslModeParam(rawUrl) : rawUrl;
  const pool = new Pool({
    connectionString: poolUrl,
    ...(ssl !== undefined ? { ssl } : {}),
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
