import { spawnSync } from "node:child_process";
import console from "node:console";
import { resolve } from "node:path";
import process from "node:process";
import { fileURLToPath, URL } from "node:url";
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
    runOrThrow("docker", ["compose", "up", "-d", "--wait", "postgres"]);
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
