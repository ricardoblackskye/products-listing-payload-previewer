import { describe, expect, it, vi } from "vitest";
import { WixApiError } from "./errors.js";
import {
  computeBackoffDelayMs,
  executeWithRetry,
  isRetryableHttpStatus,
  parseRetryAfterMs,
  resolveRetryConfig,
} from "./retry.js";

describe("wix retry engine", () => {
  it("classifies retryable HTTP statuses accurately", () => {
    for (const status of [429, 500, 502, 503, 504]) {
      expect(isRetryableHttpStatus(status)).toBe(true);
    }

    for (const status of [200, 400, 401, 403, 404, 409]) {
      expect(isRetryableHttpStatus(status)).toBe(false);
    }
  });

  it("parses Retry-After integer seconds and HTTP-date headers", () => {
    expect(parseRetryAfterMs("2")).toBe(2000);
    expect(parseRetryAfterMs(" 0 ")).toBe(0);

    const nowMs = Date.parse("2026-12-10T15:00:00Z");
    expect(parseRetryAfterMs("Thu, 10 Dec 2026 15:00:05 GMT", nowMs)).toBe(5000);
    expect(parseRetryAfterMs("Thu, 10 Dec 2026 14:59:50 GMT", nowMs)).toBe(0);

    expect(parseRetryAfterMs(null)).toBeNull();
    expect(parseRetryAfterMs("")).toBeNull();
    expect(parseRetryAfterMs("   ")).toBeNull();
    expect(parseRetryAfterMs("not-a-valid-header")).toBeNull();
  });

  it("computes exponential backoff with jitter bounds, Retry-After precedence, and maxDelayMs ceiling", () => {
    const minJitterConfig = resolveRetryConfig({
      baseDelayMs: 200,
      maxDelayMs: 1_000,
      jitterRatio: 0.25,
      random: () => 0,
    });
    const maxJitterConfig = resolveRetryConfig({
      baseDelayMs: 200,
      maxDelayMs: 1_000,
      jitterRatio: 0.25,
      random: () => 1,
    });

    // Attempt 0: exp = 200, +/- 25% => [150, 250]
    expect(computeBackoffDelayMs(0, minJitterConfig)).toBe(150);
    expect(computeBackoffDelayMs(0, maxJitterConfig)).toBe(250);

    // Attempt 1: exp = 400, +/- 25% => [300, 500]
    expect(computeBackoffDelayMs(1, minJitterConfig)).toBe(300);
    expect(computeBackoffDelayMs(1, maxJitterConfig)).toBe(500);

    // Attempt 3: exp = min(1000, 1600) = 1000, capped at maxDelayMs
    expect(computeBackoffDelayMs(3, minJitterConfig)).toBe(750);
    expect(computeBackoffDelayMs(3, maxJitterConfig)).toBe(1_000);

    // Retry-After takes precedence when larger than jittered backoff, capped by maxDelayMs
    expect(computeBackoffDelayMs(0, minJitterConfig, 700)).toBe(700);
    expect(computeBackoffDelayMs(0, minJitterConfig, 2_500)).toBe(1_000);

    // Ignored when respectRetryAfter is false
    const ignoreRetryAfterConfig = resolveRetryConfig({
      baseDelayMs: 200,
      maxDelayMs: 1_000,
      jitterRatio: 0,
      respectRetryAfter: false,
      random: () => 0.5,
    });
    expect(computeBackoffDelayMs(0, ignoreRetryAfterConfig, 800)).toBe(200);
  });

  it("normalizes retry configuration bounds", () => {
    const resolved = resolveRetryConfig({
      maxRetries: -2,
      baseDelayMs: 500,
      maxDelayMs: 100,
      jitterRatio: 1.8,
    });

    expect(resolved.maxRetries).toBe(0);
    expect(resolved.baseDelayMs).toBe(500);
    expect(resolved.maxDelayMs).toBe(500);
    expect(resolved.jitterRatio).toBe(1);
  });

  it("returns immediately on first-attempt success with retryCount 0", async () => {
    const sleep = vi.fn(async (_ms: number) => {});
    const operation = vi.fn(async () => ({ retry: false as const, value: { id: "prod-1" } }));

    const result = await executeWithRetry(operation, { sleep });

    expect(result).toEqual({ value: { id: "prod-1" }, retryCount: 0 });
    expect(operation).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it("recovers after transient retries and sleeps for exact computed delays", async () => {
    const sleep = vi.fn(async (_ms: number) => {});
    const attempts: number[] = [];

    const result = await executeWithRetry(
      async (attempt) => {
        attempts.push(attempt);
        if (attempt === 0) {
          return {
            retry: true as const,
            retryAfterMs: null,
            buildError: (retryCount) => new Error(`attempt ${retryCount} failed`),
          };
        }
        if (attempt === 1) {
          return {
            retry: true as const,
            retryAfterMs: 750,
            buildError: (retryCount) => new Error(`attempt ${retryCount} failed`),
          };
        }
        return { retry: false as const, value: "ok" };
      },
      {
        maxRetries: 3,
        baseDelayMs: 200,
        maxDelayMs: 5_000,
        jitterRatio: 0,
        random: () => 0.5,
        sleep,
      },
    );

    expect(result).toEqual({ value: "ok", retryCount: 2 });
    expect(attempts).toEqual([0, 1, 2]);
    expect(sleep).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenNthCalledWith(1, 200);
    expect(sleep).toHaveBeenNthCalledWith(2, 750);
  });

  it("throws buildError(maxRetries) when retries are exhausted", async () => {
    const sleep = vi.fn(async (_ms: number) => {});

    await expect(
      executeWithRetry(
        async () => ({
          retry: true as const,
          retryAfterMs: null,
          buildError: (retryCount) =>
            new WixApiError({
              message: "Rate limited",
              status: 429,
              code: "RATE_LIMITED",
              retryCount,
              method: "POST",
              path: "/stores/v3/products-with-inventory",
              retryAfterSeconds: 2,
            }),
        }),
        {
          maxRetries: 2,
          baseDelayMs: 100,
          jitterRatio: 0,
          sleep,
        },
      ),
    ).rejects.toMatchObject({
      name: "WixApiError",
      status: 429,
      retryCount: 2,
      retryAfterSeconds: 2,
    });

    expect(sleep).toHaveBeenCalledTimes(2);
  });

  it("propagates thrown non-retryable errors immediately without sleeping", async () => {
    const sleep = vi.fn(async (_ms: number) => {});
    const badRequest = new WixApiError({
      message: "Bad request",
      status: 400,
      code: "BAD_REQUEST",
      retryCount: 0,
      method: "POST",
      path: "/stores/v3/products-with-inventory",
    });

    await expect(
      executeWithRetry(
        async () => {
          throw badRequest;
        },
        { maxRetries: 3, sleep },
      ),
    ).rejects.toBe(badRequest);

    expect(sleep).not.toHaveBeenCalled();
  });
});
