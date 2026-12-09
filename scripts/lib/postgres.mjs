import net from "node:net";
import { URL } from "node:url";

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

    /** @param {boolean} reachable */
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

    await new Promise((resolve) => globalThis.setTimeout(resolve, intervalMs));
  }

  throw new Error(
    `Timed out waiting for PostgreSQL at ${host}:${port} after ${timeoutMs}ms. Run "pnpm db:up" or verify Docker is running.`,
  );
}
