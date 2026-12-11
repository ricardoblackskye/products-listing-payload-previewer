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
 * Verify live repository files conform to Accepted ADR invariants (0001-0010).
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

  // ADR-0007: Drizzle ORM + pg persistence layer with versioned SQL migrations
  checksRun += 1;
  const dbPkgRaw = readChecked(rootDir, "packages/db/package.json", errors, "0007");
  if (dbPkgRaw) {
    const dbPkg = JSON.parse(dbPkgRaw);
    if (!dbPkg.dependencies?.["drizzle-orm"] || !dbPkg.dependencies?.pg) {
      errors.push('[ADR-0007] packages/db/package.json must depend on "drizzle-orm" and "pg"');
    }
  }
  const drizzleJournal = readChecked(
    rootDir,
    "packages/db/drizzle/meta/_journal.json",
    errors,
    "0007",
  );
  if (drizzleJournal && !drizzleJournal.includes('"entries"')) {
    errors.push(
      "[ADR-0007] packages/db/drizzle/meta/_journal.json must track versioned migrations",
    );
  }

  // ADR-0008: React 19 shared UI component library with Vitest jsdom and RTL
  checksRun += 1;
  const uiPkgRaw = readChecked(rootDir, "packages/ui/package.json", errors, "0008");
  if (uiPkgRaw) {
    const uiPkg = JSON.parse(uiPkgRaw);
    if (typeof uiPkg.peerDependencies?.react !== "string" || !uiPkg.peerDependencies.react.trim()) {
      errors.push('[ADR-0008] packages/ui/package.json must declare "peerDependencies.react"');
    }
  }
  const uiTsconfigRaw = readChecked(rootDir, "packages/ui/tsconfig.json", errors, "0008");
  if (uiTsconfigRaw) {
    const uiTsconfig = JSON.parse(uiTsconfigRaw);
    if (uiTsconfig.compilerOptions?.jsx !== "react-jsx") {
      errors.push(
        '[ADR-0008] packages/ui/tsconfig.json must set "compilerOptions.jsx" to "react-jsx"',
      );
    }
  }
  const uiVitestCfg = readChecked(rootDir, "packages/ui/vitest.config.ts", errors, "0008");
  if (uiVitestCfg && !/environment:\s*["']jsdom["']/.test(uiVitestCfg)) {
    errors.push(
      '[ADR-0008] packages/ui/vitest.config.ts must configure the "jsdom" test environment',
    );
  }

  // ADR-0009: Next.js 15 App Router apps with server-side Wix sync orchestration
  checksRun += 1;
  const dealerPkgRaw = readChecked(rootDir, "apps/dealer-portal/package.json", errors, "0009");
  if (dealerPkgRaw) {
    const dealerPkg = JSON.parse(dealerPkgRaw);
    for (const dep of ["next", "react", "react-dom"]) {
      if (
        typeof dealerPkg.dependencies?.[dep] !== "string" ||
        !dealerPkg.dependencies[dep].trim()
      ) {
        errors.push(
          `[ADR-0009] apps/dealer-portal/package.json must declare "dependencies.${dep}"`,
        );
      }
    }
  }
  const dealerNextCfg = readChecked(rootDir, "apps/dealer-portal/next.config.mjs", errors, "0009");
  if (dealerNextCfg && !/serverExternalPackages:\s*\[[^\]]*["']pg["']/.test(dealerNextCfg)) {
    errors.push(
      '[ADR-0009] apps/dealer-portal/next.config.mjs must declare serverExternalPackages containing "pg"',
    );
  }

  // ADR-0010: Remote Supabase TLS/RLS and live Wix Stores REST wire-format alignment
  checksRun += 1;
  const rlsMigration = readChecked(
    rootDir,
    "packages/db/drizzle/0001_enable_rls.sql",
    errors,
    "0010",
  );
  if (
    rlsMigration &&
    (!/ALTER TABLE\s+"public"\."listings"\s+ENABLE ROW LEVEL SECURITY/i.test(rlsMigration) ||
      !/ALTER TABLE\s+"public"\."sync_events"\s+ENABLE ROW LEVEL SECURITY/i.test(rlsMigration))
  ) {
    errors.push(
      "[ADR-0010] packages/db/drizzle/0001_enable_rls.sql must enable ROW LEVEL SECURITY on listings and sync_events",
    );
  }
  const dbClient = readChecked(rootDir, "packages/db/src/client.ts", errors, "0010");
  if (dbClient && !dbClient.includes("export function resolvePoolSslConfig")) {
    errors.push("[ADR-0010] packages/db/src/client.ts must export resolvePoolSslConfig");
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
