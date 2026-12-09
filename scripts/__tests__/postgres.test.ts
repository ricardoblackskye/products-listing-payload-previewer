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
