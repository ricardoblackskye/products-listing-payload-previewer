import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const ROOT_DIR = resolve(fileURLToPath(new URL("../..", import.meta.url)));

describe("local infrastructure config", () => {
  it("defines a pinned PostgreSQL service with healthcheck, volume, and env-injected credentials", () => {
    const composeContent = readFileSync(resolve(ROOT_DIR, "docker-compose.yml"), "utf8");

    expect(composeContent).toMatch(/image:\s*postgres:16\.4-alpine/);
    expect(composeContent).toMatch(/healthcheck:/);
    expect(composeContent).toMatch(/pg_isready/);
    expect(composeContent).toMatch(/postgres_data:\/var\/lib\/postgresql\/data/);
    expect(composeContent).toMatch(/volumes:\s*\n\s*postgres_data:/);
    expect(composeContent).toMatch(/POSTGRES_USER:\s*\$\{POSTGRES_USER:\?/);
    expect(composeContent).toMatch(/POSTGRES_PASSWORD:\s*\$\{POSTGRES_PASSWORD:\?/);
    expect(composeContent).toMatch(/POSTGRES_DB:\s*\$\{POSTGRES_DB:\?/);
  });

  it("documents all required environment variables in .env.example", () => {
    const envExample = readFileSync(resolve(ROOT_DIR, ".env.example"), "utf8");
    const requiredKeys = [
      "POSTGRES_USER",
      "POSTGRES_PASSWORD",
      "POSTGRES_DB",
      "POSTGRES_PORT",
      "DATABASE_URL",
      "WIX_API_KEY",
      "WIX_SITE_ID",
      "WIX_ACCOUNT_ID",
      "WIX_API_BASE_URL",
    ];

    for (const key of requiredKeys) {
      expect(envExample).toMatch(new RegExp(`^${key}=.+$`, "m"));
    }

    expect(envExample).toMatch(/^WIX_API_BASE_URL=http:\/\/(127\.0\.0\.1|localhost):/m);
    expect(envExample).toMatch(/^DATABASE_URL=postgresql:\/\//m);
  });

  it("passes runtime database and Wix env vars through Turborepo strict env mode", () => {
    const turboConfig = JSON.parse(readFileSync(resolve(ROOT_DIR, "turbo.json"), "utf8")) as {
      globalPassThroughEnv?: string[];
    };

    expect(turboConfig.globalPassThroughEnv).toEqual(
      expect.arrayContaining([
        "DATABASE_URL",
        "WIX_API_KEY",
        "WIX_SITE_ID",
        "WIX_ACCOUNT_ID",
        "WIX_API_BASE_URL",
      ]),
    );
  });
});
