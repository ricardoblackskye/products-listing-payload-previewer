import { setTimeout as delay } from "node:timers/promises";

export interface WixRetryConfig {
  readonly maxRetries?: number;
  readonly baseDelayMs?: number;
  readonly maxDelayMs?: number;
  readonly jitterRatio?: number;
  readonly respectRetryAfter?: boolean;
  readonly sleep?: (ms: number) => Promise<void>;
  readonly random?: () => number;
}

export interface ResolvedWixRetryConfig {
  readonly maxRetries: number;
  readonly baseDelayMs: number;
  readonly maxDelayMs: number;
  readonly jitterRatio: number;
  readonly respectRetryAfter: boolean;
  readonly sleep: (ms: number) => Promise<void>;
  readonly random: () => number;
}

const DEFAULT_MAX_RETRIES = 3;
const DEFAULT_BASE_DELAY_MS = 250;
const DEFAULT_MAX_DELAY_MS = 5_000;
const DEFAULT_JITTER_RATIO = 0.25;

function defaultSleep(ms: number): Promise<void> {
  return delay(ms);
}

export function resolveRetryConfig(config?: WixRetryConfig): ResolvedWixRetryConfig {
  const maxRetries =
    config?.maxRetries !== undefined && Number.isFinite(config.maxRetries)
      ? Math.max(0, Math.floor(config.maxRetries))
      : DEFAULT_MAX_RETRIES;
  const baseDelayMs =
    config?.baseDelayMs !== undefined && Number.isFinite(config.baseDelayMs)
      ? Math.max(0, config.baseDelayMs)
      : DEFAULT_BASE_DELAY_MS;
  const rawMaxDelayMs =
    config?.maxDelayMs !== undefined && Number.isFinite(config.maxDelayMs)
      ? config.maxDelayMs
      : DEFAULT_MAX_DELAY_MS;
  const maxDelayMs = Math.max(baseDelayMs, rawMaxDelayMs);
  const rawJitterRatio =
    config?.jitterRatio !== undefined && Number.isFinite(config.jitterRatio)
      ? config.jitterRatio
      : DEFAULT_JITTER_RATIO;
  const jitterRatio = Math.min(1, Math.max(0, rawJitterRatio));

  return {
    maxRetries,
    baseDelayMs,
    maxDelayMs,
    jitterRatio,
    respectRetryAfter: config?.respectRetryAfter ?? true,
    sleep: config?.sleep ?? defaultSleep,
    random: config?.random ?? Math.random,
  };
}

export function isRetryableHttpStatus(status: number): boolean {
  return status === 429 || (status >= 500 && status <= 599);
}

export function parseRetryAfterMs(headerValue: string | null, nowMs = Date.now()): number | null {
  if (headerValue === null) {
    return null;
  }

  const trimmed = headerValue.trim();
  if (trimmed.length === 0) {
    return null;
  }

  if (/^\d+$/.test(trimmed)) {
    return Number.parseInt(trimmed, 10) * 1000;
  }

  const parsedMs = Date.parse(trimmed);
  if (Number.isFinite(parsedMs)) {
    return Math.max(0, parsedMs - nowMs);
  }

  return null;
}

export function computeBackoffDelayMs(
  attempt: number,
  config: ResolvedWixRetryConfig,
  retryAfterMs?: number | null,
): number {
  const exp = Math.min(config.maxDelayMs, config.baseDelayMs * 2 ** Math.max(0, attempt));
  const spread = exp * config.jitterRatio;
  const jitterOffset = (config.random() * 2 - 1) * spread;
  const jittered = Math.max(0, Math.min(config.maxDelayMs, Math.round(exp + jitterOffset)));

  if (
    config.respectRetryAfter &&
    retryAfterMs !== undefined &&
    retryAfterMs !== null &&
    Number.isFinite(retryAfterMs)
  ) {
    return Math.min(config.maxDelayMs, Math.max(jittered, Math.max(0, Math.round(retryAfterMs))));
  }

  return jittered;
}

export type RetryAttemptOutcome<T> =
  | { readonly retry: false; readonly value: T }
  | {
      readonly retry: true;
      readonly retryAfterMs: number | null;
      readonly buildError: (retryCount: number) => Error;
    };

export async function executeWithRetry<T>(
  operation: (attempt: number) => Promise<RetryAttemptOutcome<T>>,
  config?: WixRetryConfig,
): Promise<{ readonly value: T; readonly retryCount: number }> {
  const resolved = resolveRetryConfig(config);

  for (let attempt = 0; attempt <= resolved.maxRetries; attempt += 1) {
    const outcome = await operation(attempt);
    if (!outcome.retry) {
      return { value: outcome.value, retryCount: attempt };
    }

    if (attempt >= resolved.maxRetries) {
      throw outcome.buildError(attempt);
    }

    const delayMs = computeBackoffDelayMs(attempt, resolved, outcome.retryAfterMs);
    await resolved.sleep(delayMs);
  }

  throw new Error("Retry loop exited unexpectedly");
}
