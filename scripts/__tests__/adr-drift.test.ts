import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import {
  checkArchitecturalDrift,
  detectArchitecturalChangesRequiringAdrReview,
  parseAdrDocument,
  runAdrDriftGuard,
  validateAdrDirectory,
} from "../lib/adr-drift.mjs";

const tempDirs: string[] = [];

function createTempRepo(): string {
  const dir = mkdtempSync(join(tmpdir(), "salvage-adr-test-"));
  tempDirs.push(dir);
  return dir;
}

function makeValidAdr(id: string, title: string, status = "Accepted"): string {
  return [
    `# ${id} — ${title}`,
    "",
    "- **Date:** 2026-12-09",
    `- **Status:** ${status}`,
    "",
    "## Context",
    "",
    "Background context explaining why this architectural decision is required.",
    "",
    "## Decision",
    "",
    "Concrete decision stating the chosen approach and structural enforcement.",
    "",
    "## Consequences",
    "",
    "- Clear trade-off and operational impact documented here.",
    "",
  ].join("\n");
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe("ADR parser and structural validator", () => {
  it("accepts a well-formed ADR matching Issue #15 format", () => {
    const parsed = parseAdrDocument(
      makeValidAdr("0001", "Tenant attribution is write-once"),
      "0001-tenant-attribution.md",
    );

    expect(parsed.errors).toEqual([]);
    expect(parsed.id).toBe("0001");
    expect(parsed.title).toBe("Tenant attribution is write-once");
    expect(parsed.date).toBe("2026-12-09");
    expect(parsed.status).toBe("Accepted");
    expect(parsed.sections).toEqual(["Context", "Decision", "Consequences"]);
  });

  it("rejects mismatched heading ID, missing em-dash, bad status, bad date, or missing sections", () => {
    const badAdr = [
      "# 0002 - Wrong dash and ID",
      "",
      "- **Date:** 12/09/2026",
      "- **Status:** Draft",
      "",
      "## Context",
      "",
      "Only context provided.",
      "",
    ].join("\n");

    const parsed = parseAdrDocument(badAdr, "0001-bad-adr.md");
    expect(parsed.errors.length).toBeGreaterThanOrEqual(4);
    expect(parsed.errors.some((e) => /heading/i.test(e))).toBe(true);
    expect(parsed.errors.some((e) => /date/i.test(e))).toBe(true);
    expect(parsed.errors.some((e) => /status/i.test(e))).toBe(true);
    expect(parsed.errors.some((e) => /Decision/.test(e))).toBe(true);
    expect(parsed.errors.some((e) => /Consequences/.test(e))).toBe(true);
  });

  it("rejects empty section bodies and placeholder text", () => {
    const emptyBodyAdr = [
      "# 0001 — Empty sections test",
      "",
      "- **Date:** 2026-12-09",
      "- **Status:** Accepted",
      "",
      "## Context",
      "",
      "TBD",
      "",
      "## Decision",
      "",
      "## Consequences",
      "",
      "- Valid consequence.",
      "",
    ].join("\n");

    const parsed = parseAdrDocument(emptyBodyAdr, "0001-empty.md");
    expect(parsed.errors.some((e) => /Context.*placeholder/i.test(e))).toBe(true);
    expect(parsed.errors.some((e) => /Decision.*empty/i.test(e))).toBe(true);
  });

  it("validates sequential numbering, index sync, and superseded-by targets in docs/adr", () => {
    const root = createTempRepo();
    const adrDir = join(root, "docs", "adr");
    mkdirSync(adrDir, { recursive: true });

    writeFileSync(join(adrDir, "0000-template.md"), makeValidAdr("0000", "Decision title"), "utf8");
    writeFileSync(
      join(adrDir, "0001-first-decision.md"),
      makeValidAdr("0001", "First decision", "Superseded by 0002"),
      "utf8",
    );
    writeFileSync(
      join(adrDir, "0002-second-decision.md"),
      makeValidAdr("0002", "Second decision"),
      "utf8",
    );
    writeFileSync(
      join(adrDir, "README.md"),
      [
        "# Architecture Decision Records",
        "",
        "| ID | Title | Status |",
        "| --- | --- | --- |",
        "| [0001](./0001-first-decision.md) | First decision | Superseded by 0002 |",
        "| [0002](./0002-second-decision.md) | Second decision | Accepted |",
        "",
      ].join("\n"),
      "utf8",
    );

    const valid = validateAdrDirectory(root);
    expect(valid.errors).toEqual([]);
    expect(valid.adrs).toHaveLength(2);

    // Introduce numbering gap (0004 without 0003) and missing index entry
    writeFileSync(
      join(adrDir, "0004-skipped-number.md"),
      makeValidAdr("0004", "Skipped number", "Superseded by 9999"),
      "utf8",
    );

    const invalid = validateAdrDirectory(root);
    expect(invalid.errors.some((e) => /sequential/i.test(e))).toBe(true);
    expect(invalid.errors.some((e) => /0004-skipped-number\.md.*README\.md/i.test(e))).toBe(true);
    expect(invalid.errors.some((e) => /9999/.test(e))).toBe(true);
  });

  it("detects architectural file changes that require ADR review when docs/adr is untouched", () => {
    const noAdr = detectArchitecturalChangesRequiringAdrReview([
      "docker-compose.yml",
      "packages/types/src/listing.ts",
    ]);
    expect(noAdr.requiresAdrUpdate).toBe(true);
    expect(noAdr.architecturalFiles).toEqual([
      "docker-compose.yml",
      "packages/types/src/listing.ts",
    ]);
    expect(noAdr.adrFiles).toEqual([]);

    const withAdr = detectArchitecturalChangesRequiringAdrReview([
      "docker-compose.yml",
      "docs/adr/0007-new-db.md",
    ]);
    expect(withAdr.requiresAdrUpdate).toBe(false);
    expect(withAdr.adrFiles).toEqual(["docs/adr/0007-new-db.md"]);

    const nonArch = detectArchitecturalChangesRequiringAdrReview([
      "apps/storefront/src/index.test.ts",
    ]);
    expect(nonArch.requiresAdrUpdate).toBe(false);
  });
});

const REPO_ROOT = resolve(fileURLToPath(new URL("../..", import.meta.url)));

describe("live repository ADR drift guard", () => {
  it("passes all structural ADR checks and architectural invariants on the current repository", () => {
    const result = runAdrDriftGuard(REPO_ROOT);
    expect(result.errors).toEqual([]);
    expect(result.ok).toBe(true);
    expect(result.adrCount).toBeGreaterThanOrEqual(10);
    expect(result.checksRun).toBe(10);
  });

  it("reports ADR-0001/ADR-0002 drift when a synthetic repo violates strict TS or pinned Postgres", () => {
    const fakeRoot = createTempRepo();
    writeFileSync(join(fakeRoot, "pnpm-workspace.yaml"), "packages:\n  - apps/*\n", "utf8");
    writeFileSync(
      join(fakeRoot, "package.json"),
      JSON.stringify({ name: "fake", packageManager: "npm@10.0.0" }),
      "utf8",
    );
    writeFileSync(
      join(fakeRoot, "tsconfig.base.json"),
      JSON.stringify({ compilerOptions: { strict: false } }),
      "utf8",
    );
    writeFileSync(
      join(fakeRoot, "docker-compose.yml"),
      "services:\n  postgres:\n    image: postgres:latest\n",
      "utf8",
    );

    const result = checkArchitecturalDrift(fakeRoot);
    expect(result.errors.some((e) => e.includes("[ADR-0001]"))).toBe(true);
    expect(result.errors.some((e) => e.includes("[ADR-0002]"))).toBe(true);
  });
});
