import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const ROOT_DIR = resolve(fileURLToPath(new URL("../..", import.meta.url)));

describe("GitHub Actions CI workflow", () => {
  it("triggers on pull_request and push to main with pnpm caching and PostgreSQL service", () => {
    const ciWorkflow = readFileSync(resolve(ROOT_DIR, ".github/workflows/ci.yml"), "utf8");

    expect(ciWorkflow).toMatch(/push:\s*\n\s+branches:\s*\n\s+-\s*main/);
    expect(ciWorkflow).toMatch(/pull_request:\s*\n\s+branches:\s*\n\s+-\s*main/);
    expect(ciWorkflow).toMatch(/permissions:\s*\n\s+contents:\s*read/);
    expect(ciWorkflow).toMatch(/concurrency:/);
    expect(ciWorkflow).toMatch(
      /cancel-in-progress:\s*\$\{\{\s*github\.ref != 'refs\/heads\/main'\s*\}\}/,
    );
    expect(ciWorkflow).toMatch(/image:\s*postgres:16\.4-alpine/);
    expect(ciWorkflow).toMatch(/--health-cmd/);
    expect(ciWorkflow).toMatch(/pg_isready/);
    expect(ciWorkflow).toMatch(/uses:\s*actions\/checkout@v7/);
    expect(ciWorkflow).toMatch(/uses:\s*pnpm\/action-setup@v4/);
    expect(ciWorkflow).not.toMatch(/uses:\s*pnpm\/action-setup@v4\s*\n\s+with:\s*\n\s+version:/);
    expect(ciWorkflow).toMatch(/uses:\s*actions\/setup-node@v4/);
    expect(ciWorkflow).toMatch(/node-version:\s*"22"/);
    expect(ciWorkflow).toMatch(/cache:\s*"pnpm"/);
  });

  it("runs install, setup, format:check, lint, typecheck, build, and test with local-only defaults", () => {
    const ciWorkflow = readFileSync(resolve(ROOT_DIR, ".github/workflows/ci.yml"), "utf8");

    expect(ciWorkflow).toMatch(/pnpm install --frozen-lockfile/);
    expect(ciWorkflow).toMatch(/pnpm run setup/);
    expect(ciWorkflow).toMatch(/SKIP_DOCKER:\s*"1"/);
    expect(ciWorkflow).toMatch(/pnpm run format:check/);
    expect(ciWorkflow).toMatch(/pnpm run check:adr/);
    expect(ciWorkflow).toMatch(/pnpm run lint/);
    expect(ciWorkflow).toMatch(/pnpm run typecheck/);
    expect(ciWorkflow).toMatch(/pnpm run build/);
    expect(ciWorkflow).toMatch(/pnpm run test/);
    expect(ciWorkflow).toMatch(/WIX_API_BASE_URL:\s*http:\/\/127\.0\.0\.1:4010/);
  });
});
