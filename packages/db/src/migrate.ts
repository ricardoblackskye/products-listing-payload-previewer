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
