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

function readDatabaseUrlFromRootEnv(): string | undefined {
  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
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
