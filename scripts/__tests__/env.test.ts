import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { applyEnvDefaults, ensureEnvFile, parseEnvContent } from "../lib/env.mjs";

const tempDirs: string[] = [];

function createTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "salvage-env-test-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe("scripts/lib/env.mjs", () => {
  it("parses key-value lines while ignoring comments, blank lines, and matching quotes", () => {
    const parsed = parseEnvContent(
      [
        "# comment line",
        "",
        "POSTGRES_USER=salvage",
        'DATABASE_URL="postgresql://salvage:pass@127.0.0.1:5432/salvage_hub?schema=public"',
        "WIX_API_KEY='local-mock-key'",
        "INLINE_EQUALS=a=b=c",
      ].join("\n"),
    );

    expect(parsed).toEqual({
      POSTGRES_USER: "salvage",
      DATABASE_URL: "postgresql://salvage:pass@127.0.0.1:5432/salvage_hub?schema=public",
      WIX_API_KEY: "local-mock-key",
      INLINE_EQUALS: "a=b=c",
    });
  });

  it("copies .env.example to .env when missing and does not overwrite an existing .env", () => {
    const dir = createTempDir();
    writeFileSync(join(dir, ".env.example"), "DATABASE_URL=postgresql://example\n", "utf8");

    const first = ensureEnvFile(dir);
    expect(first.created).toBe(true);
    expect(readFileSync(first.envPath, "utf8")).toBe("DATABASE_URL=postgresql://example\n");

    writeFileSync(first.envPath, "DATABASE_URL=postgresql://custom\n", "utf8");
    const second = ensureEnvFile(dir);
    expect(second.created).toBe(false);
    expect(readFileSync(second.envPath, "utf8")).toBe("DATABASE_URL=postgresql://custom\n");
  });

  it("loads defaults from .env or falls back to .env.example without overwriting injected variables", () => {
    const dir = createTempDir();
    writeFileSync(
      join(dir, ".env.example"),
      "DATABASE_URL=postgresql://from-example\nWIX_API_BASE_URL=http://127.0.0.1:4010\n",
      "utf8",
    );

    const targetEnv: Record<string, string | undefined> = {
      DATABASE_URL: "postgresql://injected-by-ci",
      WIX_API_BASE_URL: undefined,
    };

    const applied = applyEnvDefaults(dir, targetEnv);
    expect(targetEnv.DATABASE_URL).toBe("postgresql://injected-by-ci");
    expect(targetEnv.WIX_API_BASE_URL).toBe("http://127.0.0.1:4010");
    expect(applied).toEqual({ WIX_API_BASE_URL: "http://127.0.0.1:4010" });
  });
});
