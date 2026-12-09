import { URL } from "node:url";

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

/**
 * Extract a string URL representation from a fetch input safely.
 * @param {unknown} input
 * @returns {string}
 */
function resolveUrlInput(input) {
  if (typeof input === "string") {
    return input;
  }
  if (input instanceof URL) {
    return input.toString();
  }
  if (
    typeof input === "object" &&
    input !== null &&
    "url" in input &&
    typeof input.url === "string"
  ) {
    return input.url;
  }
  return String(input);
}

/**
 * Determine whether a fetch input targets a local loopback host.
 * @param {string | URL | Request} input
 * @returns {boolean}
 */
export function isLoopbackUrl(input) {
  const rawUrl = resolveUrlInput(input);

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
      const label = resolveUrlInput(input);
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
