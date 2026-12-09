# ADR Folder, Seeded Architecture Decisions & Drift Guard (Issue #15) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Establish a rigorous Architecture Decision Record (`docs/adr/`) library seeded with comprehensive ADRs capturing all existing repository decisions (`0001`–`0006`) and backed by an automated, CI-enforced ADR drift guard (`pnpm run check:adr` + Vitest tests) covering both ADR structural/index integrity and live code-to-ADR invariant checks.

**Architecture:** Store numbered ADRs (`0001`–`0006`), a starter template (`0000-template.md`), and a synchronized index (`README.md`) under `docs/adr/` using the exact Issue #15 format (`# NNNN — Title`, `- **Date:** YYYY-MM-DD`, `- **Status:** ...`, `## Context`, `## Decision`, `## Consequences`). Implement a zero-dependency cross-platform Node ESM drift guard under `scripts/lib/adr-drift.mjs` with CLI runner `scripts/check-adr-drift.mjs` that validates (1) ADR numbering, formatting, status references, and `docs/adr/README.md` index synchronization, (2) live repository invariants mapped directly to each `Accepted` ADR, and (3) architectural-change detection (`detectArchitecturalChangesRequiringAdrReview`) for future PR auto-documentation workflows. Wire `pnpm run check:adr` into root `package.json`, `scripts/__tests__/adr-drift.test.ts`, and `.github/workflows/ci.yml`.

**Tech Stack:** Markdown (Prettier + Markdownlint aligned), Node.js 20+ ESM (`node:fs`, `node:path`, `node:url`, `node:process`), TypeScript `checkJs` (`scripts/tsconfig.json`), Vitest 4 (`infra` project), ESLint 9, GitHub Actions CI + MegaLinter v10.

## Global Constraints

- From Issue #15: Create `docs/adr/` folder for rigorous Architecture Decision Records (prep for auto-documentation).
- From Issue #15: Capture existing design decisions comprehensively by seeding the initial ADRs (`0001`–`0006`).
- From Issue #15: Every ADR MUST strictly follow this exact format:
  - Heading line 1: `# NNNN — <Title>` (4-digit zero-padded number, space, em-dash `—`, space, title)
  - Metadata bullets: `- **Date:** YYYY-MM-DD` and `- **Status:** <Status>` (`Accepted`, `Proposed`, `Deprecated`, or `Superseded by NNNN`)
  - Level-2 sections in order: `## Context`, `## Decision`, `## Consequences`
- From Issue #15: Provide an automated ADR drift guard mechanism verifying both ADR structural/index integrity and live architectural invariants against the codebase.
- CI & MegaLinter compatibility: All Markdown files in `docs/adr/` must satisfy `.markdownlint.json` (`MD001`, `MD004`, `MD022`, `MD024`, `MD025`, `MD026`, `MD034`, `MD040`) and Prettier (`.prettierrc.json`). All `.mjs` scripts must pass `tsc --noEmit -p scripts/tsconfig.json` (`checkJs: true`) and `eslint scripts`. Zero hardcoded secrets or external network calls.
- Platform requirement: Zero new npm dependencies; cross-platform Windows PowerShell and Linux/POSIX execution.
- Git hygiene: Work on branch `feat/issue-15-adr-docs-and-drift-guard`; stage only files touched by each task (do not touch, revert, or stage unrelated unstaged edits such as `README.md`).

---

## File Structure

| File                                                                            | Responsibility                                                                                                                                                                                                                                 |
| ------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `docs/adr/0000-template.md`                                                     | Canonical ADR starter template matching Issue #15's exact heading, metadata, and section structure.                                                                                                                                            |
| `docs/adr/README.md`                                                            | ADR governance guide, status lifecycle rules, drift guard usage, and complete index table of ADRs `0001`–`0006`.                                                                                                                               |
| `docs/adr/0001-turborepo-pnpm-esm-monorepo-workspace.md`                        | ADR 0001: Turborepo + pnpm ESM monorepo layout, strict TypeScript, dual tsconfig build/typecheck, and Vitest workspace projects.                                                                                                               |
| `docs/adr/0002-offline-first-sandbox-and-env-injected-infra.md`                 | ADR 0002: Pinned `postgres:16.4-alpine` Compose service, env-only credentials, cross-platform `pnpm setup`, and offline loopback test guard.                                                                                                   |
| `docs/adr/0003-ci-megalinter-and-sha256-git-compatibility.md`                   | ADR 0003: Split CI + MegaLinter v10 pipeline, workspace ESLint 9 flat config, Gitleaks/Secretlint boundaries, and `actions/checkout@v7` for SHA-256 Git repos.                                                                                 |
| `docs/adr/0004-shared-zod-v4-domain-contracts-as-single-source-of-truth.md`     | ADR 0004: `@salvage/types` Zod v4 schemas as single source of truth, draft vs Wix publish validation split, and downstream compile-time contract wiring.                                                                                       |
| `docs/adr/0005-wix-catalog-v1-v3-version-routing-and-sku-handle-idempotency.md` | ADR 0005: Wix Catalog V1/V3 version detection routing, deterministic `skuToWixHandle` idempotency, paired inventory creation, and `SyncEvent` auditing.                                                                                        |
| `docs/adr/0006-adr-governance-and-automated-drift-guard.md`                     | ADR 0006: Meta-ADR defining ADR format rules, index sync, code-to-ADR invariant verification, and architectural-change path tracking.                                                                                                          |
| `scripts/lib/adr-drift.mjs`                                                     | Zero-dependency ESM library exporting `parseAdrDocument`, `validateAdrDirectory`, `checkArchitecturalDrift`, `detectArchitecturalChangesRequiringAdrReview`, and `runAdrDriftGuard`.                                                           |
| `scripts/check-adr-drift.mjs`                                                   | Executable CLI entry point for `pnpm run check:adr`, printing structured pass/failure diagnostics and exiting non-zero on any drift violation.                                                                                                 |
| `scripts/__tests__/adr-drift.test.ts`                                           | Comprehensive Vitest suite testing ADR format validation, sequential numbering, index sync, superseding references, code-to-ADR drift detection (positive & negative fixture cases), architectural-change detection, and live repo compliance. |
| `package.json`                                                                  | Adds `"check:adr": "node scripts/check-adr-drift.mjs"`.                                                                                                                                                                                        |
| `.github/workflows/ci.yml`                                                      | Runs `pnpm run check:adr` as an automated PR/push gate.                                                                                                                                                                                        |
| `scripts/__tests__/ci-workflows.test.ts`                                        | Asserts `.github/workflows/ci.yml` invokes `pnpm run check:adr`.                                                                                                                                                                               |

---

### Task 1: ADR Drift Guard Core Library & Unit Tests (`scripts/lib/adr-drift.mjs`)

**Files:**

- Create: `scripts/lib/adr-drift.mjs`
- Create: `scripts/check-adr-drift.mjs`
- Test: `scripts/__tests__/adr-drift.test.ts`

**Interfaces:**

- Consumes: Node built-ins (`node:fs`, `node:path`, `node:url`, `node:process`, `node:console`).
- Produces:
  - `ARCHITECTURAL_CHANGE_PATTERNS: readonly RegExp[]`
  - `parseAdrDocument(content: string, filename: string): { id: string | null; title: string | null; date: string | null; status: string | null; sections: string[]; errors: string[] }`
  - `validateAdrDirectory(rootDir: string): { adrs: Array<{ id: string; filename: string; title: string; date: string; status: string }>; errors: string[] }`
  - `checkArchitecturalDrift(rootDir: string): { checksRun: number; errors: string[] }`
  - `detectArchitecturalChangesRequiringAdrReview(changedFiles: readonly string[]): { architecturalFiles: string[]; adrFiles: string[]; requiresAdrUpdate: boolean }`
  - `runAdrDriftGuard(rootDir: string): { ok: boolean; adrCount: number; checksRun: number; errors: string[] }`
  - CLI `scripts/check-adr-drift.mjs`

- [ ] **Step 1: Write the failing unit tests for the ADR drift guard**

Create `scripts/__tests__/adr-drift.test.ts`:

```ts
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import {
  detectArchitecturalChangesRequiringAdrReview,
  parseAdrDocument,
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

// Placeholder constant kept for Task 4 live-repository drift test
export const REPO_ROOT = resolve(fileURLToPath(new URL("../..", import.meta.url)));
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm exec vitest run --project infra scripts/__tests__/adr-drift.test.ts`
Expected: FAIL with module resolution error (`Failed to resolve import "../lib/adr-drift.mjs"`).

- [ ] **Step 3: Implement `scripts/lib/adr-drift.mjs` and `scripts/check-adr-drift.mjs`**

Create `scripts/lib/adr-drift.mjs`:

```javascript
import console from "node:console";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const ADR_FILENAME_PATTERN = /^(\d{4})-[a-z0-9]+(?:-[a-z0-9]+)*\.md$/;
const ADR_HEADING_PATTERN = /^#\s+(\d{4})\s+—\s+(.+)$/;
const ADR_DATE_PATTERN = /^-\s+\*\*Date:\*\*\s+(\d{4}-\d{2}-\d{2})$/m;
const ADR_STATUS_PATTERN =
  /^-\s+\*\*Status:\*\*\s+(Accepted|Proposed|Deprecated|Superseded by \d{4})$/m;
const REQUIRED_SECTIONS = ["Context", "Decision", "Consequences"];
const PLACEHOLDER_PATTERN = /^(?:tbd|todo|fill in|placeholder|\.\.\.)$/i;

/** @type {readonly RegExp[]} */
export const ARCHITECTURAL_CHANGE_PATTERNS = [
  /^pnpm-workspace\.yaml$/,
  /^turbo\.json$/,
  /^tsconfig\.base\.json$/,
  /^docker-compose\.yml$/,
  /^\.github\/workflows\/.+\.ya?ml$/,
  /^\.mega-linter\.yml$/,
  /^packages\/types\/src\/(?!.*\.test\.ts$).+\.ts$/,
  /^packages\/db\/(?:prisma|drizzle)\//,
];

/**
 * Validate YYYY-MM-DD represents a real calendar date.
 * @param {string} dateStr
 * @returns {boolean}
 */
function isValidIsoDate(dateStr) {
  const parts = dateStr.split("-").map((part) => Number.parseInt(part, 10));
  const year = parts[0];
  const month = parts[1];
  const day = parts[2];
  if (year === undefined || month === undefined || day === undefined) {
    return false;
  }
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
}

/**
 * Parse and validate a single ADR markdown document against Issue #15 format rules.
 * @param {string} content
 * @param {string} filename
 * @returns {{
 *   id: string | null;
 *   title: string | null;
 *   date: string | null;
 *   status: string | null;
 *   sections: string[];
 *   errors: string[];
 * }}
 */
export function parseAdrDocument(content, filename) {
  /** @type {string[]} */
  const errors = [];
  const normalized = content.replace(/\r\n/g, "\n");
  const lines = normalized.split("\n");
  const firstLine = (lines[0] ?? "").trim();

  const fileMatch = ADR_FILENAME_PATTERN.exec(filename);
  const expectedId = fileMatch ? (fileMatch[1] ?? null) : null;

  const headingMatch = ADR_HEADING_PATTERN.exec(firstLine);
  let id = null;
  let title = null;
  if (!headingMatch) {
    errors.push(
      `${filename}: First line heading must match "# NNNN — <Title>" with an em-dash (got: "${firstLine}")`,
    );
  } else {
    id = headingMatch[1] ?? null;
    title = (headingMatch[2] ?? "").trim();
    if (expectedId && id !== expectedId) {
      errors.push(`${filename}: Heading ID "${id}" does not match filename prefix "${expectedId}"`);
    }
    if (!title || PLACEHOLDER_PATTERN.test(title)) {
      errors.push(`${filename}: Heading title must be a non-empty descriptive title`);
    }
  }

  const dateMatch = ADR_DATE_PATTERN.exec(normalized);
  const date = dateMatch ? (dateMatch[1] ?? null) : null;
  if (!date) {
    errors.push(`${filename}: Missing or malformed "- **Date:** YYYY-MM-DD" metadata bullet`);
  } else if (!isValidIsoDate(date)) {
    errors.push(`${filename}: Invalid calendar date "${date}"`);
  }

  const statusMatch = ADR_STATUS_PATTERN.exec(normalized);
  const status = statusMatch ? (statusMatch[1] ?? null) : null;
  if (!status) {
    errors.push(
      `${filename}: Missing or invalid "- **Status:** Accepted | Proposed | Deprecated | Superseded by NNNN" metadata bullet`,
    );
  }

  /** @type {Array<{ name: string; startLine: number }>} */
  const headingPositions = [];
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] ?? "";
    const match = /^##\s+(.+)$/.exec(line.trim());
    if (match && match[1]) {
      headingPositions.push({ name: match[1].trim(), startLine: i });
    }
  }

  const sections = headingPositions.map((h) => h.name);

  for (const required of REQUIRED_SECTIONS) {
    const idx = headingPositions.findIndex((h) => h.name === required);
    if (idx === -1) {
      errors.push(`${filename}: Missing required section "## ${required}"`);
      continue;
    }

    const current = headingPositions[idx];
    const next = headingPositions[idx + 1];
    if (!current) {
      continue;
    }
    const endLine = next ? next.startLine : lines.length;
    const body = lines
      .slice(current.startLine + 1, endLine)
      .join("\n")
      .trim();

    if (!body) {
      errors.push(`${filename}: Section "## ${required}" must not be empty`);
    } else if (PLACEHOLDER_PATTERN.test(body)) {
      errors.push(`${filename}: Section "## ${required}" contains placeholder text ("${body}")`);
    }
  }

  const requiredIndices = REQUIRED_SECTIONS.map((name) => sections.indexOf(name));
  if (
    requiredIndices.every((index) => index !== -1) &&
    !(
      (requiredIndices[0] ?? -1) < (requiredIndices[1] ?? -1) &&
      (requiredIndices[1] ?? -1) < (requiredIndices[2] ?? -1)
    )
  ) {
    errors.push(
      `${filename}: Required sections must appear in order: Context, Decision, Consequences`,
    );
  }

  return { id, title, date, status, sections, errors };
}

/**
 * Validate docs/adr/ directory structure, sequential numbering, format, and README index sync.
 * @param {string} rootDir
 * @returns {{
 *   adrs: Array<{ id: string; filename: string; title: string; date: string; status: string }>;
 *   errors: string[];
 * }}
 */
export function validateAdrDirectory(rootDir) {
  const adrDir = resolve(rootDir, "docs", "adr");
  /** @type {string[]} */
  const errors = [];
  /** @type {Array<{ id: string; filename: string; title: string; date: string; status: string }>} */
  const adrs = [];

  if (!existsSync(adrDir)) {
    return { adrs, errors: ["Missing docs/adr directory"] };
  }

  const readmePath = join(adrDir, "README.md");
  const templatePath = join(adrDir, "0000-template.md");
  if (!existsSync(readmePath)) {
    errors.push("Missing docs/adr/README.md index file");
  }
  if (!existsSync(templatePath)) {
    errors.push("Missing docs/adr/0000-template.md template file");
  }

  const entries = readdirSync(adrDir)
    .filter((name) => name.endsWith(".md") && name !== "README.md" && name !== "0000-template.md")
    .sort();

  if (entries.length === 0) {
    errors.push("docs/adr contains no numbered ADR files (expected at least 0001-*.md)");
    return { adrs, errors };
  }

  /** @type {Set<string>} */
  const seenIds = new Set();

  for (let i = 0; i < entries.length; i += 1) {
    const filename = entries[i];
    if (!filename) {
      continue;
    }

    const nameMatch = ADR_FILENAME_PATTERN.exec(filename);
    if (!nameMatch || !nameMatch[1]) {
      errors.push(
        `docs/adr/${filename}: Filename must match NNNN-kebab-case-slug.md (e.g. 0001-my-decision.md)`,
      );
      continue;
    }

    const fileId = nameMatch[1];
    if (seenIds.has(fileId)) {
      errors.push(`docs/adr/${filename}: Duplicate ADR number "${fileId}"`);
    }
    seenIds.add(fileId);

    const expectedSequential = String(i + 1).padStart(4, "0");
    if (fileId !== expectedSequential) {
      errors.push(
        `docs/adr/${filename}: ADR numbering must be sequential without gaps (expected "${expectedSequential}", got "${fileId}")`,
      );
    }

    const content = readFileSync(join(adrDir, filename), "utf8");
    const parsed = parseAdrDocument(content, filename);
    errors.push(...parsed.errors);

    if (parsed.id && parsed.title && parsed.date && parsed.status) {
      adrs.push({
        id: parsed.id,
        filename,
        title: parsed.title,
        date: parsed.date,
        status: parsed.status,
      });
    }
  }

  for (const adr of adrs) {
    const supersededMatch = /^Superseded by (\d{4})$/.exec(adr.status);
    if (supersededMatch && supersededMatch[1] && !seenIds.has(supersededMatch[1])) {
      errors.push(
        `docs/adr/${adr.filename}: Status references missing superseding ADR "${supersededMatch[1]}"`,
      );
    }
  }

  if (existsSync(readmePath)) {
    const readme = readFileSync(readmePath, "utf8");
    for (const adr of adrs) {
      if (!readme.includes(`./${adr.filename}`)) {
        errors.push(`docs/adr/${adr.filename}: Not linked in docs/adr/README.md index`);
      }
      if (!readme.includes(adr.title)) {
        errors.push(
          `docs/adr/${adr.filename}: Title "${adr.title}" missing from docs/adr/README.md`,
        );
      }
    }

    const linkedFiles = [...readme.matchAll(/\.\/(\d{4}-[a-z0-9-]+\.md)/g)]
      .map((match) => match[1])
      .filter((name) => Boolean(name) && name !== "0000-template.md");
    for (const linked of linkedFiles) {
      if (linked && !entries.includes(linked)) {
        errors.push(`docs/adr/README.md: Links to missing ADR file "./${linked}"`);
      }
    }
  }

  return { adrs, errors };
}

/**
 * Safely read a UTF-8 file relative to rootDir, recording an error if missing.
 * @param {string} rootDir
 * @param {string} relPath
 * @param {string[]} errors
 * @param {string} adrId
 * @returns {string | null}
 */
function readChecked(rootDir, relPath, errors, adrId) {
  const fullPath = resolve(rootDir, relPath);
  if (!existsSync(fullPath)) {
    errors.push(`[ADR-${adrId}] Missing required file: ${relPath}`);
    return null;
  }
  return readFileSync(fullPath, "utf8");
}

/**
 * Verify live repository files conform to Accepted ADR invariants (0001-0006).
 * @param {string} rootDir
 * @returns {{ checksRun: number; errors: string[] }}
 */
export function checkArchitecturalDrift(rootDir) {
  /** @type {string[]} */
  const errors = [];
  let checksRun = 0;

  const expectedWorkspaces = [
    "packages/types",
    "packages/db",
    "packages/wix-mock",
    "packages/wix-client",
    "packages/ui",
    "apps/storefront",
    "apps/dealer-portal",
  ];
  const downstreamWorkspaces = expectedWorkspaces.filter((dir) => dir !== "packages/types");

  // ADR-0001: Turborepo + pnpm ESM workspace topology & strict TypeScript
  checksRun += 1;
  const pnpmWorkspace = readChecked(rootDir, "pnpm-workspace.yaml", errors, "0001");
  if (
    pnpmWorkspace &&
    (!pnpmWorkspace.includes("apps/*") || !pnpmWorkspace.includes("packages/*"))
  ) {
    errors.push('[ADR-0001] pnpm-workspace.yaml must cover "apps/*" and "packages/*"');
  }

  const rootPkgRaw = readChecked(rootDir, "package.json", errors, "0001");
  if (rootPkgRaw) {
    const rootPkg = JSON.parse(rootPkgRaw);
    if (typeof rootPkg.packageManager !== "string" || !rootPkg.packageManager.startsWith("pnpm@")) {
      errors.push('[ADR-0001] Root package.json must pin packageManager to "pnpm@<version>"');
    }
    if (rootPkg.type !== "module") {
      errors.push('[ADR-0001] Root package.json must declare "type": "module"');
    }
  }

  const tsconfigBaseRaw = readChecked(rootDir, "tsconfig.base.json", errors, "0001");
  if (tsconfigBaseRaw) {
    const tsconfigBase = JSON.parse(tsconfigBaseRaw);
    if (tsconfigBase.compilerOptions?.strict !== true) {
      errors.push('[ADR-0001] tsconfig.base.json must enforce "strict": true');
    }
    if (tsconfigBase.compilerOptions?.noUncheckedIndexedAccess !== true) {
      errors.push('[ADR-0001] tsconfig.base.json must enforce "noUncheckedIndexedAccess": true');
    }
  }

  // ADR-0002: Offline-first sandbox testing and env-injected PostgreSQL
  checksRun += 1;
  const compose = readChecked(rootDir, "docker-compose.yml", errors, "0002");
  if (compose) {
    if (!/image:\s*postgres:\d+\.\d+/.test(compose) || /image:\s*postgres:latest/.test(compose)) {
      errors.push(
        "[ADR-0002] docker-compose.yml must pin a specific postgres version (never :latest)",
      );
    }
    if (!compose.includes("${POSTGRES_PASSWORD:?")) {
      errors.push(
        "[ADR-0002] docker-compose.yml must inject POSTGRES_PASSWORD via required env syntax",
      );
    }
  }
  for (const ws of expectedWorkspaces) {
    const vitestCfg = readChecked(rootDir, `${ws}/vitest.config.ts`, errors, "0002");
    if (vitestCfg && !vitestCfg.includes("scripts/vitest.setup.mjs")) {
      errors.push(`[ADR-0002] ${ws}/vitest.config.ts must wire ../../scripts/vitest.setup.mjs`);
    }
  }

  // ADR-0003: Split CI + MegaLinter v10 pipeline with SHA-256 Git support
  checksRun += 1;
  const ciYml = readChecked(rootDir, ".github/workflows/ci.yml", errors, "0003");
  const mlYml = readChecked(rootDir, ".github/workflows/megalinter.yml", errors, "0003");
  const mlCfg = readChecked(rootDir, ".mega-linter.yml", errors, "0003");
  if (ciYml && !ciYml.includes("actions/checkout@v7")) {
    errors.push(
      "[ADR-0003] .github/workflows/ci.yml must use actions/checkout@v7 for SHA-256 Git support",
    );
  }
  if (
    mlYml &&
    (!mlYml.includes("actions/checkout@v7") || !mlYml.includes("oxsecurity/megalinter@v10"))
  ) {
    errors.push(
      "[ADR-0003] .github/workflows/megalinter.yml must use actions/checkout@v7 and oxsecurity/megalinter@v10",
    );
  }
  if (
    mlCfg &&
    (!mlCfg.includes("TYPESCRIPT_ES_CLI_EXECUTABLE: node_modules/.bin/eslint") ||
      !mlCfg.includes("JAVASCRIPT_ES_CLI_EXECUTABLE: node_modules/.bin/eslint"))
  ) {
    errors.push("[ADR-0003] .mega-linter.yml must execute workspace node_modules/.bin/eslint");
  }

  // ADR-0004: @salvage/types single source of truth across downstream workspaces
  checksRun += 1;
  for (const ws of downstreamWorkspaces) {
    const pkgRaw = readChecked(rootDir, `${ws}/package.json`, errors, "0004");
    if (pkgRaw) {
      const pkg = JSON.parse(pkgRaw);
      if (pkg.type !== "module") {
        errors.push(`[ADR-0001] ${ws}/package.json must declare "type": "module"`);
      }
      if (pkg.dependencies?.["@salvage/types"] !== "workspace:*") {
        errors.push(`[ADR-0004] ${ws}/package.json must depend on "@salvage/types": "workspace:*"`);
      }
    }
    const entry = readChecked(rootDir, `${ws}/src/index.ts`, errors, "0004");
    if (entry && !entry.includes("@salvage/types")) {
      errors.push(
        `[ADR-0004] ${ws}/src/index.ts must import domain contracts from "@salvage/types"`,
      );
    }
  }

  // ADR-0005: Wix Catalog V1/V3 version routing & deterministic SKU-to-handle idempotency
  checksRun += 1;
  const wixTypes = readChecked(rootDir, "packages/types/src/wix.ts", errors, "0005");
  if (wixTypes) {
    for (const symbol of [
      "WixCatalogModeSchema",
      "WixCatalogVersionResponseSchema",
      "skuToWixHandle",
      "WixV3CreateProductWithInventoryRequestSchema",
      "SyncEventSchema",
    ]) {
      if (
        !wixTypes.includes(`export const ${symbol}`) &&
        !wixTypes.includes(`export function ${symbol}`)
      ) {
        errors.push(`[ADR-0005] packages/types/src/wix.ts must export ${symbol}`);
      }
    }
  }

  // ADR-0006: ADR drift guard enforced in CI
  checksRun += 1;
  if (ciYml && !ciYml.includes("pnpm run check:adr")) {
    errors.push('[ADR-0006] .github/workflows/ci.yml must run "pnpm run check:adr"');
  }

  return { checksRun, errors };
}

/**
 * Inspect a list of changed repository-relative paths to flag architectural changes
 * that did not accompany a docs/adr/ update.
 * @param {readonly string[]} changedFiles
 * @returns {{ architecturalFiles: string[]; adrFiles: string[]; requiresAdrUpdate: boolean }}
 */
export function detectArchitecturalChangesRequiringAdrReview(changedFiles) {
  const normalized = changedFiles.map((file) => file.replace(/\\/g, "/"));
  const architecturalFiles = normalized.filter((file) =>
    ARCHITECTURAL_CHANGE_PATTERNS.some((pattern) => pattern.test(file)),
  );
  const adrFiles = normalized.filter(
    (file) =>
      file.startsWith("docs/adr/") && file.endsWith(".md") && !file.endsWith("0000-template.md"),
  );

  return {
    architecturalFiles,
    adrFiles,
    requiresAdrUpdate: architecturalFiles.length > 0 && adrFiles.length === 0,
  };
}

/**
 * Execute full ADR structural + architectural drift guard.
 * @param {string} rootDir
 * @returns {{ ok: boolean; adrCount: number; checksRun: number; errors: string[] }}
 */
export function runAdrDriftGuard(rootDir) {
  const structural = validateAdrDirectory(rootDir);
  const architectural = checkArchitecturalDrift(rootDir);
  const errors = [...structural.errors, ...architectural.errors];

  return {
    ok: errors.length === 0,
    adrCount: structural.adrs.length,
    checksRun: architectural.checksRun,
    errors,
  };
}

/**
 * Pretty-print a drift guard report to console.
 * @param {{ ok: boolean; adrCount: number; checksRun: number; errors: string[] }} result
 */
export function logDriftGuardResult(result) {
  if (result.ok) {
    console.log(
      `[adr-drift] OK: ${result.adrCount} ADRs validated and ${result.checksRun} architectural invariant groups passed.`,
    );
    return;
  }

  console.error(`[adr-drift] FAILED with ${result.errors.length} violation(s):`);
  for (const error of result.errors) {
    console.error(`  - ${error}`);
  }
}
```

Create `scripts/check-adr-drift.mjs`:

```javascript
import process from "node:process";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { logDriftGuardResult, runAdrDriftGuard } from "./lib/adr-drift.mjs";

const ROOT_DIR = resolve(fileURLToPath(new URL("..", import.meta.url)));
const result = runAdrDriftGuard(ROOT_DIR);

logDriftGuardResult(result);
if (!result.ok) {
  process.exit(1);
}
```

- [ ] **Step 4: Run tests and typecheck to verify they pass**

Run: `pnpm exec vitest run --project infra scripts/__tests__/adr-drift.test.ts`
Expected: PASS (`5 passed`).

Run: `pnpm exec tsc --noEmit -p scripts/tsconfig.json`
Expected: Exit `0` with zero errors.

- [ ] **Step 5: Commit**

```bash
git add scripts/lib/adr-drift.mjs scripts/check-adr-drift.mjs scripts/__tests__/adr-drift.test.ts
git commit -m "feat(adr): add ADR structural validator and architectural drift guard (#15)"
```

---

### Task 2: Create `docs/adr/` Template, Index & Seed ADRs `0001`–`0003` (Workspace, Infra, CI)

**Files:**

- Create: `docs/adr/0000-template.md`
- Create: `docs/adr/README.md`
- Create: `docs/adr/0001-turborepo-pnpm-esm-monorepo-workspace.md`
- Create: `docs/adr/0002-offline-first-sandbox-and-env-injected-infra.md`
- Create: `docs/adr/0003-ci-megalinter-and-sha256-git-compatibility.md`

**Interfaces:**

- Consumes: Exact ADR format rules validated by `parseAdrDocument` and `validateAdrDirectory` in `scripts/lib/adr-drift.mjs` (Task 1).
- Produces: `docs/adr/` template, index README, and ADRs `0001`–`0003` documenting existing infrastructure and tooling decisions.

- [ ] **Step 1: Create `docs/adr/0000-template.md`**

Create `docs/adr/0000-template.md`:

```markdown
# 0000 — Short imperative decision title

- **Date:** YYYY-MM-DD
- **Status:** Proposed

## Context

Describe the engineering or product problem, constraints, and forces that require a decision. Cite the specific files, workflows, or interfaces affected.

## Decision

State the chosen architecture clearly and concisely, including how the decision is enforced structurally in code, configuration, or tests.

## Consequences

- Document positive outcomes and guarantees established by this decision.
- Document trade-offs, limitations, or operational costs accepted as a result.
- Document any migration or follow-up actions required when changing or superseding this decision.
```

- [ ] **Step 2: Create `docs/adr/0001-turborepo-pnpm-esm-monorepo-workspace.md`**

Create `docs/adr/0001-turborepo-pnpm-esm-monorepo-workspace.md`:

```markdown
# 0001 — Turborepo + pnpm ESM workspace topology with strict TypeScript

- **Date:** 2026-12-09
- **Status:** Accepted

## Context

The Salvage Hub Storefront and Wix Ingestion platform combines two Next.js applications (`apps/storefront`, `apps/dealer-portal`) with five shared libraries (`packages/types`, `packages/db`, `packages/wix-client`, `packages/ui`, `packages/wix-mock`). The repository also serves as a benchmark for autonomous agent workflows where workspace dependency graphs, shared contracts, builds, and tests must resolve deterministically from a single root command without version drift or cross-package hoisting bugs.

## Decision

Standardize the repository as a `pnpm` workspace (`pnpm-workspace.yaml` covering `apps/*` and `packages/*`) orchestrated by Turborepo v2 (`turbo.json`) with `^build` topological task ordering across `build`, `lint`, `typecheck`, and `test`. Pin `"packageManager": "pnpm@12.28.0"` in root `package.json`, enforce ESM (`"type": "module"`) across the root and every workspace package, and share a strict TypeScript base (`tsconfig.base.json` with `"strict": true`, `"noUncheckedIndexedAccess": true`, `"isolatedModules": true`, and `"moduleResolution": "Bundler"`). Each workspace maintains dual `tsconfig.json` (typechecking source and tests) and `tsconfig.build.json` (emitting clean `dist/` without test files), alongside Vitest 4 workspace projects registered in root `vitest.config.ts`.

## Consequences

- Changes to shared packages automatically trigger ordered downstream builds, typechecks, and tests through Turborepo caching and strict `workspace:*` resolution.
- Every package and root script uses ESM with explicit `.js` relative import extensions for compiled outputs, eliminating CommonJS/ESM interop ambiguity on Node 20+.
- Contributors and CI must invoke the pinned `pnpm` version via Corepack or `pnpm/action-setup@v4`; unconfigured local shims (such as inactive `nvm` shims) cannot shadow the workspace package manager.
```

- [ ] **Step 3: Create `docs/adr/0002-offline-first-sandbox-and-env-injected-infra.md`**

Create `docs/adr/0002-offline-first-sandbox-and-env-injected-infra.md`:

```markdown
# 0002 — Offline-first sandbox testing and env-injected local PostgreSQL

- **Date:** 2026-12-09
- **Status:** Accepted

## Context

Automated tests and autonomous agent runs must execute deterministically inside ephemeral sandboxes where outbound internet access is disabled and live Wix API credentials are absent. At the same time, developers need a single cross-platform command to provision local PostgreSQL on both Windows PowerShell and POSIX/Linux hosts without embedding credentials in source control or Docker Compose files.

## Decision

Define a pinned `postgres:16.4-alpine` service with a `pg_isready` healthcheck and persistent `postgres_data` volume in `docker-compose.yml`, requiring `POSTGRES_USER`, `POSTGRES_PASSWORD`, and `POSTGRES_DB` strictly via Compose required-variable syntax (`${VAR:?...}`) with documented non-secret defaults in `.env.example`. Provide a zero-dependency Node ESM bootstrapper (`scripts/setup.mjs`, invoked via `pnpm run setup`) that idempotently copies `.env.example` to `.env`, boots PostgreSQL with `docker compose up -d --wait postgres` unless already reachable or `SKIP_DOCKER=1`, confirms TCP readiness via `scripts/lib/postgres.mjs`, and runs `@salvage/db` `migrate` and `seed`. Enforce offline-by-default testing across all seven workspaces by wiring `scripts/vitest.setup.mjs` into every workspace `vitest.config.ts`, applying `.env`/`.env.example` defaults without overwriting CI-injected variables, validating `WIX_API_BASE_URL` targets loopback, and wrapping `globalThis.fetch` via `scripts/lib/network-guard.mjs` to reject non-loopback requests unless `ALLOW_OUTBOUND_NETWORK=1` is explicitly set.

## Consequences

- `pnpm run build && pnpm run test` runs reliably with zero outbound internet calls and zero hardcoded secrets across local machines, CI, and isolated sandboxes.
- `docker compose up -d --wait postgres` prevents Docker Desktop host-proxy TCP readiness races before PostgreSQL completes `initdb`.
- Future frontend tests adopting `jsdom` or `happy-dom` that issue relative `fetch("/api/...")` calls will need `isLoopbackUrl` extended to resolve relative paths against `globalThis.location`.
```

- [ ] **Step 4: Create `docs/adr/0003-ci-megalinter-and-sha256-git-compatibility.md`**

Create `docs/adr/0003-ci-megalinter-and-sha256-git-compatibility.md`:

```markdown
# 0003 — Split GitHub Actions CI + MegaLinter v10 pipeline with SHA-256 Git support

- **Date:** 2026-12-09
- **Status:** Accepted

## Context

Every pull request and push to `main` requires automated verification of formatting, linting, type safety, builds, tests, and secret hygiene without introducing conflicting linter rules or brittle runner setup. During initial PR validation, two platform constraints surfaced: this GitHub repository uses Git's SHA-256 object format (64-character commit hashes, rejected by `actions/checkout@v4`), and MegaLinter v8 passed legacy `--no-eslintrc` flags incompatible with ESLint 9 flat config (`eslint.config.mjs`).

## Decision

Split automated verification into two least-privilege (`permissions: contents: read`) GitHub Actions workflows with `cancel-in-progress: ${{ github.ref != 'refs/heads/main' }}`:

1. `.github/workflows/ci.yml` (`Verify Monorepo`): uses `actions/checkout@v7` (SHA-256 support), `pnpm/action-setup@v4` (honoring root `packageManager`), `actions/setup-node@v4` (`node-version: "22"`, `cache: "pnpm"`), and a pinned `postgres:16.4-alpine` service container to execute `pnpm install --frozen-lockfile`, `SKIP_DOCKER=1 pnpm run setup`, `pnpm run format:check`, `pnpm run lint`, `pnpm run typecheck` (including `scripts/tsconfig.json` via `checkJs`), `pnpm run build`, and `pnpm run test`.
2. `.github/workflows/megalinter.yml` (`MegaLinter`): uses `actions/checkout@v7` (`fetch-depth: 0`), pre-installs workspace dependencies, and runs `oxsecurity/megalinter@v10` configured by `.mega-linter.yml` with an explicit linter allowlist (`TYPESCRIPT_ES`, `JAVASCRIPT_ES`, `JAVASCRIPT_PRETTIER`, `JSON_JSONLINT`, `JSON_PRETTIER`, `YAML_YAMLLINT`, `YAML_PRETTIER`, `MARKDOWN_MARKDOWNLINT`, `DOCKERFILE_HADOLINT`, `REPOSITORY_GITLEAKS`, `REPOSITORY_SECRETLINT`). Point `TYPESCRIPT_ES_CLI_EXECUTABLE` and `JAVASCRIPT_ES_CLI_EXECUTABLE` at `node_modules/.bin/eslint` (covering `.ts`, `.js`, and `.mjs`) and align `.yamllint.yml`, `.markdownlint.json`, `.gitleaks.toml` (`[[allowlists]]`), `.secretlintrc.json`, and `.secretlintignore` so linters never conflict with Prettier/ESLint and application source paths (`apps/**`, `packages/**`, `scripts/lib/**`, `scripts/setup.mjs`, `.github/**`) are never excluded from secret scanning.

## Consequences

- Required branch-protection checks (`Verify Monorepo` and `MegaLinter`) execute cleanly on `ubuntu-latest` against SHA-256 Git refs and ESLint 9 flat config with zero manual intervention.
- Back-to-back merges to `main` are never canceled mid-run, while superseded PR pushes still cancel redundant jobs quickly.
- Upgrading `eslint` or MegaLinter major versions requires keeping `oxsecurity/megalinter` and workspace `node_modules/.bin/eslint` aligned in `.mega-linter.yml`.
```

- [ ] **Step 5: Create `docs/adr/README.md` (temporary index for 0001–0003, completed with 0004–0006 in Task 3)**

Create `docs/adr/README.md`:

```markdown
# Architecture Decision Records (ADRs)

This directory captures durable architectural decisions for the Salvage Hub Storefront & Wix Ingestion monorepo. Every decision is version-controlled alongside the codebase and verified by the automated ADR drift guard (`pnpm run check:adr`).

## Required Format

Copy [0000-template.md](./0000-template.md) when proposing a new ADR. Every numbered ADR (`NNNN-kebab-case-slug.md`) must include:

- Heading line 1: `# NNNN — <Title>` (4-digit zero-padded ID matching the filename prefix, separated by an em-dash `—`)
- Metadata bullets: `- **Date:** YYYY-MM-DD` and `- **Status:** Accepted | Proposed | Deprecated | Superseded by NNNN`
- Sections in exact order: `## Context`, `## Decision`, `## Consequences`

## Drift Guard

Run `pnpm run check:adr` locally (also enforced in `.github/workflows/ci.yml` and `pnpm run test`) to verify:

1. Sequential numbering with zero gaps or duplicate IDs.
2. Exact format, valid ISO dates, valid status values, and valid `Superseded by NNNN` references.
3. Synchronization between numbered ADR files and the index table below.
4. Live codebase invariants tied to each `Accepted` ADR (`ADR-0001` through `ADR-0006`).

## Decision Index

| ID                                                             | Title                                                                      | Date       | Status   |
| -------------------------------------------------------------- | -------------------------------------------------------------------------- | ---------- | -------- |
| [0001](./0001-turborepo-pnpm-esm-monorepo-workspace.md)        | Turborepo + pnpm ESM workspace topology with strict TypeScript             | 2026-12-09 | Accepted |
| [0002](./0002-offline-first-sandbox-and-env-injected-infra.md) | Offline-first sandbox testing and env-injected local PostgreSQL            | 2026-12-09 | Accepted |
| [0003](./0003-ci-megalinter-and-sha256-git-compatibility.md)   | Split GitHub Actions CI + MegaLinter v10 pipeline with SHA-256 Git support | 2026-12-09 | Accepted |
```

- [ ] **Step 6: Verify formatting and structural ADR validation on `0001`–`0003`**

Run: `pnpm exec prettier --write docs/adr/*.md && pnpm exec prettier --check docs/adr/*.md`
Expected: `All matched files use Prettier code style!`

Run: `node -e "import('./scripts/lib/adr-drift.mjs').then(m => { const r = m.validateAdrDirectory(process.cwd()); console.log(r); if (r.errors.length) process.exit(1); })"`
Expected: `3` ADRs validated with `errors: []`.

- [ ] **Step 7: Commit**

```bash
git add docs/adr/0000-template.md docs/adr/README.md docs/adr/0001-turborepo-pnpm-esm-monorepo-workspace.md docs/adr/0002-offline-first-sandbox-and-env-injected-infra.md docs/adr/0003-ci-megalinter-and-sha256-git-compatibility.md
git commit -m "docs(adr): add docs/adr template, index, and seeded ADRs 0001-0003 (#15)"
```

---

### Task 3: Seed ADRs `0004`–`0006` (Shared Types, Wix V1/V3 Sync, ADR Drift Guard) & Update Index

**Files:**

- Create: `docs/adr/0004-shared-zod-v4-domain-contracts-as-single-source-of-truth.md`
- Create: `docs/adr/0005-wix-catalog-v1-v3-version-routing-and-sku-handle-idempotency.md`
- Create: `docs/adr/0006-adr-governance-and-automated-drift-guard.md`
- Modify: `docs/adr/README.md`

**Interfaces:**

- Consumes: Exact ADR format and index rules in `scripts/lib/adr-drift.mjs` (Task 1) and `docs/adr/README.md` (Task 2).
- Produces: Complete initial ADR corpus (`0001`–`0006`) synchronized with `docs/adr/README.md`.

- [ ] **Step 1: Create `docs/adr/0004-shared-zod-v4-domain-contracts-as-single-source-of-truth.md`**

Create `docs/adr/0004-shared-zod-v4-domain-contracts-as-single-source-of-truth.md`:

```markdown
# 0004 — @salvage/types Zod v4 schemas as the single source of truth

- **Date:** 2026-12-09
- **Status:** Accepted

## Context

Antique dealer listings flow across PostgreSQL persistence (`packages/db`), Wix API adapters (`packages/wix-client`, `packages/wix-mock`), shared UI components (`packages/ui`), the dealer staging portal (`apps/dealer-portal`), and the public storefront (`apps/storefront`). Duplicating TypeScript interfaces or validation logic across workspaces invites silent schema drift where field renames, enum mismatches, or looser UI checks pass locally and break downstream integrations.

## Decision

Establish `@salvage/types` (`packages/types`) using Zod v4 as the sole canonical source of truth for domain schemas, inferred TypeScript types, and validation helpers. Separate `ListingSchema` (canonical storage for staged drafts including `DRAFT`, `READY`, `SYNCING`, `SYNCED`, and `FAILED` states) from `WixSyncReadyListingSchema` (stricter publishing requirements enforcing minimum title/description lengths and at least one HTTP/HTTPS media URL). Derive `CreateListingInputSchema` (with creation defaults) and `UpdateListingInputSchema` (`ListingInputBaseSchema.partial()`, without default wrappers) independently so partial patch updates never overwrite omitted fields with defaults. Export `parseListing`, `safeParseListing`, and `validateForWixSync` returning structured `ValidationFieldError` objects (`{ field, message, code }`) directly consumable by `<ValidationAlertList />` in `packages/ui`. Require every downstream workspace (`packages/db`, `packages/wix-mock`, `packages/wix-client`, `packages/ui`, `apps/storefront`, `apps/dealer-portal`) to depend on `"@salvage/types": "workspace:*"` and import domain contracts directly from `@salvage/types`.

## Consequences

- Modifying any canonical field or enum in `packages/types` immediately surfaces compile-time errors across dependent packages via `pnpm run typecheck` and `pnpm run build`.
- Staging incomplete dealer drafts remains ergonomic while Wix publishing rules stay centrally enforced with field-level UI diagnostics.
- Downstream packages must avoid duplicating local copies of listing, sync-status, or Wix DTO types and instead compose `Pick`/`Omit` projections from `@salvage/types`.
```

- [ ] **Step 2: Create `docs/adr/0005-wix-catalog-v1-v3-version-routing-and-sku-handle-idempotency.md`**

Create `docs/adr/0005-wix-catalog-v1-v3-version-routing-and-sku-handle-idempotency.md`:

```markdown
# 0005 — Wix Catalog V1/V3 version-routed sync with deterministic SKU-to-handle idempotency

- **Date:** 2026-12-09
- **Status:** Accepted

## Context

Wix Stores sites run either Catalog V1 or Catalog V3; sending V3 requests to a V1 site returns HTTP `403`, creating products without inventory leaves published antiques out of stock, and naive retries after transient `429 Too Many Requests` or `5xx` responses risk creating duplicate catalog entries. Both `packages/wix-client` and offline `packages/wix-mock` must agree on identical request/response contracts before implementation begins.

## Decision

Model Wix Catalog Versioning (`WixCatalogVersionResponseSchema`: `V1_CATALOG` vs `V3_CATALOG`), normalized catalog modes (`WixCatalogModeSchema`: `V1` | `V3`), Catalog V1 product and inventory DTOs, Catalog V3 paired `Create Product With Inventory` DTOs (`WixV3CreateProductWithInventoryRequestSchema`), and persistent `SyncEventSchema` audit logs (`catalogVersion`, `status`, `httpStatus`, `retryCount`, `errorMessage`) centrally in `packages/types/src/wix.ts`. Normalize dealer SKUs deterministically into lowercase kebab-case Wix V3 handles via `skuToWixHandle` (enforcing `WixV3HandleSchema`, max 100 chars, no trailing hyphen after truncation) so re-syncing an existing SKU updates the existing product idempotently rather than creating duplicates. Enforce positive price validation consistently on both V1 numeric prices and V3 decimal-string prices.

## Consequences

- `packages/wix-client` can detect site catalog version dynamically and route payloads cleanly to V1 or V3 endpoints without `403` mismatches.
- Re-running syncs after `429` throttling or operator retries is idempotent by SKU-derived handle and guarantees paired inventory records on publish.
- Dealer SKUs must contain at least one alphanumeric character so `skuToWixHandle` produces a non-empty valid handle; SKUs failing normalization are rejected during `validateForWixSync`.
```

- [ ] **Step 3: Create `docs/adr/0006-adr-governance-and-automated-drift-guard.md`**

Create `docs/adr/0006-adr-governance-and-automated-drift-guard.md`:

```markdown
# 0006 — Rigorous ADR governance and automated architectural drift guard

- **Date:** 2026-12-09
- **Status:** Accepted

## Context

Architecture documentation routinely decays when decisions live only in issue threads or ad-hoc markdown notes that are never verified against code. Preparing the repository for autonomous agent execution and future auto-documentation requires both a strict, machine-parseable ADR format under `docs/adr/` and an automated drift guard that fails CI whenever ADR metadata drifts out of sync or code violates an `Accepted` architectural invariant.

## Decision

Maintain all Architecture Decision Records in `docs/adr/` using sequential 4-digit filenames (`NNNN-kebab-case-slug.md`), the exact heading/metadata/section structure defined in `docs/adr/0000-template.md`, and a synchronized index in `docs/adr/README.md`. Enforce governance automatically through `scripts/lib/adr-drift.mjs` and `scripts/check-adr-drift.mjs` (`pnpm run check:adr`), executed in both `scripts/__tests__/adr-drift.test.ts` and `.github/workflows/ci.yml`. The drift guard validates two layers:

1. Structural and index integrity: sequential numbering, em-dash heading format, valid ISO calendar dates, allowed statuses (`Accepted`, `Proposed`, `Deprecated`, `Superseded by NNNN` with target existence check), non-empty `Context`/`Decision`/`Consequences` sections, and exact bidirectional sync with `docs/adr/README.md`.
2. Code-to-ADR invariants: live checks verifying workspace topology (`ADR-0001`), pinned PostgreSQL and offline Vitest setup (`ADR-0002`), SHA-256 `actions/checkout@v7` + MegaLinter v10 ESLint 9 config (`ADR-0003`), downstream `@salvage/types` contract coupling (`ADR-0004`), Wix V1/V3 DTO exports (`ADR-0005`), and CI enforcement of `pnpm run check:adr` (`ADR-0006`).

Expose `detectArchitecturalChangesRequiringAdrReview` in `scripts/lib/adr-drift.mjs` to support future PR auto-documentation workflows that flag changes to high-impact architectural files without an accompanying ADR update.

## Consequences

- Architectural decisions stay truthful and machine-parseable: changing a guarded invariant in code without updating or superseding its ADR fails CI immediately with the violated ADR ID.
- Adding a new architectural pattern (such as ORM selection in Issue #6 or Next.js app conventions in Issues #10–#11) requires adding a sequential ADR file, updating `docs/adr/README.md`, and optionally adding a corresponding invariant check in `scripts/lib/adr-drift.mjs`.
- Historical ADRs remain immutable records; reversing a decision creates a new numbered ADR and updates the prior ADR's status to `Superseded by NNNN`.
```

- [ ] **Step 4: Update `docs/adr/README.md` index table to include ADRs `0004`–`0006`**

Update `docs/adr/README.md` Decision Index table:

```markdown
## Decision Index

| ID                                                                             | Title                                                                              | Date       | Status   |
| ------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------- | ---------- | -------- |
| [0001](./0001-turborepo-pnpm-esm-monorepo-workspace.md)                        | Turborepo + pnpm ESM workspace topology with strict TypeScript                     | 2026-12-09 | Accepted |
| [0002](./0002-offline-first-sandbox-and-env-injected-infra.md)                 | Offline-first sandbox testing and env-injected local PostgreSQL                    | 2026-12-09 | Accepted |
| [0003](./0003-ci-megalinter-and-sha256-git-compatibility.md)                   | Split GitHub Actions CI + MegaLinter v10 pipeline with SHA-256 Git support         | 2026-12-09 | Accepted |
| [0004](./0004-shared-zod-v4-domain-contracts-as-single-source-of-truth.md)     | @salvage/types Zod v4 schemas as the single source of truth                        | 2026-12-09 | Accepted |
| [0005](./0005-wix-catalog-v1-v3-version-routing-and-sku-handle-idempotency.md) | Wix Catalog V1/V3 version-routed sync with deterministic SKU-to-handle idempotency | 2026-12-09 | Accepted |
| [0006](./0006-adr-governance-and-automated-drift-guard.md)                     | Rigorous ADR governance and automated architectural drift guard                    | 2026-12-09 | Accepted |
```

- [ ] **Step 5: Format and verify structural validation across all 6 seeded ADRs**

Run: `pnpm exec prettier --write docs/adr/*.md && pnpm exec prettier --check docs/adr/*.md`
Expected: `All matched files use Prettier code style!`

Run: `node -e "import('./scripts/lib/adr-drift.mjs').then(m => { const r = m.validateAdrDirectory(process.cwd()); console.log(r); if (r.errors.length) process.exit(1); })"`
Expected: `6` ADRs validated with `errors: []`.

- [ ] **Step 6: Commit**

```bash
git add docs/adr/0004-shared-zod-v4-domain-contracts-as-single-source-of-truth.md docs/adr/0005-wix-catalog-v1-v3-version-routing-and-sku-handle-idempotency.md docs/adr/0006-adr-governance-and-automated-drift-guard.md docs/adr/README.md
git commit -m "docs(adr): seed ADRs 0004-0006 and complete docs/adr index (#15)"
```

---

### Task 4: Wire `pnpm run check:adr` into Root Scripts, CI & Live Drift Tests

**Files:**

- Modify: `package.json`
- Modify: `.github/workflows/ci.yml`
- Modify: `scripts/__tests__/ci-workflows.test.ts`
- Modify: `scripts/__tests__/adr-drift.test.ts`

**Interfaces:**

- Consumes: `scripts/check-adr-drift.mjs`, `runAdrDriftGuard`, and `checkArchitecturalDrift` from Task 1, plus `docs/adr/` (`0001`–`0006`) from Tasks 2–3.
- Produces:
  - Root script `"check:adr": "node scripts/check-adr-drift.mjs"` in `package.json`.
  - CI step `Check ADR governance and architectural drift` running `pnpm run check:adr` in `.github/workflows/ci.yml`.
  - Live-repository drift guard assertions (including negative drift detection test) in `scripts/__tests__/adr-drift.test.ts`.

- [ ] **Step 1: Add failing live-repository and CI-wiring tests**

Update `scripts/__tests__/ci-workflows.test.ts` to add inside the second `it(...)` block:

```ts
expect(ciWorkflow).toMatch(/pnpm run check:adr/);
```

Update `scripts/__tests__/adr-drift.test.ts` to import `checkArchitecturalDrift` and `runAdrDriftGuard` and add a `describe("live repository ADR drift guard", ...)` block:

```ts
import {
  checkArchitecturalDrift,
  detectArchitecturalChangesRequiringAdrReview,
  parseAdrDocument,
  runAdrDriftGuard,
  validateAdrDirectory,
} from "../lib/adr-drift.mjs";
```

And append:

```ts
describe("live repository ADR drift guard", () => {
  it("passes all structural ADR checks and architectural invariants on the current repository", () => {
    const result = runAdrDriftGuard(REPO_ROOT);
    expect(result.errors).toEqual([]);
    expect(result.ok).toBe(true);
    expect(result.adrCount).toBeGreaterThanOrEqual(6);
    expect(result.checksRun).toBe(6);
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
```

- [ ] **Step 2: Run tests to verify they fail before wiring `package.json` and `.github/workflows/ci.yml`**

Run: `pnpm exec vitest run --project infra scripts/__tests__/adr-drift.test.ts scripts/__tests__/ci-workflows.test.ts`
Expected: FAIL because `.github/workflows/ci.yml` does not yet contain `pnpm run check:adr` (`[ADR-0006]` violation and `ci-workflows.test.ts` assertion failure).

- [ ] **Step 3: Wire `"check:adr"` in `package.json` and add the CI step in `.github/workflows/ci.yml`**

Update `package.json` `"scripts"` to include `"check:adr": "node scripts/check-adr-drift.mjs"`:

```json
  "scripts": {
    "setup": "node scripts/setup.mjs",
    "check:adr": "node scripts/check-adr-drift.mjs",
    "db:up": "docker compose up -d postgres",
```

Update `.github/workflows/ci.yml` to run `pnpm run check:adr` right after `Check formatting`:

```yaml
- name: Check formatting
  run: pnpm run format:check

- name: Check ADR governance and architectural drift
  run: pnpm run check:adr
```

- [ ] **Step 4: Format touched files and run full verification gate**

Run:

```bash
pnpm exec prettier --write package.json .github/workflows/ci.yml scripts/lib/adr-drift.mjs scripts/check-adr-drift.mjs scripts/__tests__/adr-drift.test.ts scripts/__tests__/ci-workflows.test.ts docs/adr/*.md
pnpm exec prettier --check package.json .github/workflows/ci.yml scripts/lib/adr-drift.mjs scripts/check-adr-drift.mjs scripts/__tests__/adr-drift.test.ts scripts/__tests__/ci-workflows.test.ts docs/adr/*.md plans/2026-12-09-issue-15-adr-docs-and-drift-guard.md
pnpm run check:adr
pnpm run typecheck
pnpm run lint
pnpm run build
pnpm run test
```

Expected:

- `pnpm run check:adr`: `[adr-drift] OK: 6 ADRs validated and 6 architectural invariant groups passed.` (exit `0`)
- `pnpm run typecheck`: Exit `0` (`11/11` workspaces + `scripts/tsconfig.json`)
- `pnpm run lint`: Exit `0` (`11/11` workspaces + `scripts/`)
- `pnpm run build`: Exit `0` (`7/7` workspaces)
- `pnpm run test`: Exit `0` (all 7 workspaces + `7/7` `infra` test files passing)

- [ ] **Step 5: Commit**

```bash
git add package.json .github/workflows/ci.yml scripts/__tests__/ci-workflows.test.ts scripts/__tests__/adr-drift.test.ts
git commit -m "ci(adr): enforce ADR drift guard in root scripts and GitHub Actions (#15)"
```
