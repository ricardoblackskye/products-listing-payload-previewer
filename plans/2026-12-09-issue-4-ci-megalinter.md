# GitHub Actions CI Pipeline & MegaLinter Integration (Issue #4) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Enforce automated formatting, linting, type-safety, build, unit/integration testing, and secret-scanning gates on every pull request and push to `main` via GitHub Actions and MegaLinter aligned with the repository's ESLint and Prettier rules.

**Architecture:** Split CI into two focused workflows under `.github/workflows/`: `ci.yml` (Node 22 + pnpm caching + pinned `postgres:16.4-alpine` service container running `setup`, `format:check`, `lint`, `typecheck`, `build`, and `test`) and `megalinter.yml` (`oxsecurity/megalinter@v8` with `fetch-depth: 0` and pre-installed workspace `node_modules` so ESLint 9 flat config resolves repo plugins cleanly). Tune `.mega-linter.yml`, `.yamllint.yml`, `.markdownlint.json`, `.gitleaks.toml`, `.secretlintrc.json`, and `.secretlintignore` so linters never conflict with Prettier/ESLint and synthetic local/CI Postgres placeholders do not trigger false positives while real secrets fail the build.

**Tech Stack:** GitHub Actions, `pnpm/action-setup@v4`, `actions/setup-node@v4`, PostgreSQL `16.4-alpine`, `oxsecurity/megalinter@v8`, ESLint 9, Prettier 3, Yamllint, Markdownlint, Hadolint, Gitleaks, Secretlint, Vitest 4.

## Global Constraints

- From Issue #4: Add `.github/workflows/ci.yml` running on `pull_request` and `push` to `main` with `pnpm` caching and a PostgreSQL service container.
- From Issue #4: Configure CI steps for `pnpm lint`, `pnpm typecheck`, `pnpm build`, and `pnpm test`.
- From Issue #4: Add `.github/workflows/megalinter.yml` and `.mega-linter.yml` configuration covering TypeScript/JavaScript, JSON, YAML, Markdown, Dockerfile, and secret detection (`gitleaks` / `secretlint`).
- From Issue #4: Tune MegaLinter rules to align with repo Prettier/ESLint rules so linters do not conflict.
- From Issue #4 Acceptance Criteria: PR checks fail automatically on TypeScript errors, failing unit/integration tests, lint violations, or leaked secrets.
- From Issue #4 Acceptance Criteria: CI workflow completes cleanly on a clean runner without manual intervention.
- Repo alignment: `package.json` already pins `"packageManager": "pnpm@12.28.0"` — `pnpm/action-setup@v4` MUST NOT duplicate a `version` input.
- Repo alignment: `vite@8.4.2` requires Node `^20.19.0 || >=22.12.0` — CI uses `node-version: "22"`.
- Repo alignment: PostgreSQL service container matches `docker-compose.yml` (`postgres:16.4-alpine`).
- Security hygiene: Least-privilege GitHub Actions `permissions: contents: read`; disable `FILEIO_REPORTER` in MegaLinter; never ignore application/package source directories (`apps/**`, `packages/**`, `scripts/lib/**`, `scripts/setup.mjs`) in secret scanners.
- Git hygiene: Work on branch `feat/issue-4-ci-megalinter`; stage only files touched by each task (do not touch, revert, or stage unrelated unstaged edits such as `README.md`).

---

## File Structure

| File                                          | Responsibility                                                                                                                                                                                                         |
| --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `.github/workflows/ci.yml`                    | Main CI pipeline on `push` (`main`) and `pull_request` (`main`) with pnpm caching, `postgres:16.4-alpine` service container, `SKIP_DOCKER=1 pnpm run setup`, `format:check`, `lint`, `typecheck`, `build`, and `test`. |
| `.github/workflows/megalinter.yml`            | MegaLinter v8 workflow with `fetch-depth: 0`, pnpm dependency install (for repo ESLint flat-config plugins), `oxsecurity/megalinter@v8`, and report artifact upload.                                                   |
| `.mega-linter.yml`                            | Explicit MegaLinter allowlist covering TS/JS, JSON, YAML, Markdown, Dockerfile, Gitleaks, and Secretlint, aligned to `.prettierrc.json` and `eslint.config.mjs`.                                                       |
| `.yamllint.yml`                               | Yamllint rules aligned with Prettier (`2`-space indent, no forced `---`, `truthy: disable` for GitHub Actions `on:`).                                                                                                  |
| `.markdownlint.json`                          | Markdownlint rules aligned with Prettier (disables `MD013` line-length conflicts and allows sibling-only duplicate headings).                                                                                          |
| `.gitleaks.toml`                              | Extends default Gitleaks rules while allowlisting only documented non-secret local-dev/test placeholders.                                                                                                              |
| `.secretlintrc.json`                          | Enables `@secretlint/secretlint-rule-preset-recommend` across source files.                                                                                                                                            |
| `.secretlintignore`                           | Excludes only lockfiles, `.env.example`, plan docs, and unit test fixture files containing synthetic local Postgres URLs.                                                                                              |
| `.gitignore`                                  | Adds `megalinter-reports/` so local MegaLinter runs stay untracked.                                                                                                                                                    |
| `.prettierignore`                             | Adds `megalinter-reports/` so Prettier skips generated lint reports.                                                                                                                                                   |
| `scripts/__tests__/ci-workflows.test.ts`      | Validates `.github/workflows/ci.yml` structure, triggers, PostgreSQL service, pnpm caching, and required CI commands.                                                                                                  |
| `scripts/__tests__/megalinter-config.test.ts` | Validates `.github/workflows/megalinter.yml`, `.mega-linter.yml`, and all aligned linter/secret-scanner tuning files.                                                                                                  |

---

### Task 1: GitHub Actions CI Workflow (`.github/workflows/ci.yml`)

**Files:**

- Create: `.github/workflows/ci.yml`
- Test: `scripts/__tests__/ci-workflows.test.ts`

**Interfaces:**

- Consumes:
  - Root `package.json` (`packageManager`, `setup`, `format:check`, `lint`, `typecheck`, `build`, `test`)
  - `scripts/setup.mjs` (`SKIP_DOCKER=1` mode against an external/service PostgreSQL)
- Produces:
  - `.github/workflows/ci.yml` with job `ci` (`Verify Monorepo`) runnable as a required GitHub branch-protection status check.

- [ ] **Step 1: Write the failing test for `.github/workflows/ci.yml`**

Create `scripts/__tests__/ci-workflows.test.ts`:

```ts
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
    expect(ciWorkflow).toMatch(/image:\s*postgres:16\.4-alpine/);
    expect(ciWorkflow).toMatch(/--health-cmd/);
    expect(ciWorkflow).toMatch(/pg_isready/);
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
    expect(ciWorkflow).toMatch(/pnpm run lint/);
    expect(ciWorkflow).toMatch(/pnpm run typecheck/);
    expect(ciWorkflow).toMatch(/pnpm run build/);
    expect(ciWorkflow).toMatch(/pnpm run test/);
    expect(ciWorkflow).toMatch(/WIX_API_BASE_URL:\s*http:\/\/127\.0\.0\.1:4010/);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm exec vitest run --project infra scripts/__tests__/ci-workflows.test.ts`
Expected: FAIL with `ENOENT: no such file or directory, open '.../.github/workflows/ci.yml'`.

- [ ] **Step 3: Create `.github/workflows/ci.yml`**

Create `.github/workflows/ci.yml`:

```yaml
name: CI

on:
  push:
    branches:
      - main
  pull_request:
    branches:
      - main

permissions:
  contents: read

concurrency:
  group: ci-${{ github.workflow }}-${{ github.ref }}
  cancel-in-progress: true

jobs:
  ci:
    name: Verify Monorepo
    runs-on: ubuntu-latest

    services:
      postgres:
        image: postgres:16.4-alpine
        env:
          POSTGRES_USER: salvage
          POSTGRES_PASSWORD: salvage_ci_password
          POSTGRES_DB: salvage_hub
        ports:
          - 5432:5432
        options: >-
          --health-cmd "pg_isready -U salvage -d salvage_hub"
          --health-interval 10s
          --health-timeout 5s
          --health-retries 5

    env:
      POSTGRES_USER: salvage
      POSTGRES_PASSWORD: salvage_ci_password
      POSTGRES_DB: salvage_hub
      POSTGRES_PORT: "5432"
      # secretlint-disable-next-line
      DATABASE_URL: postgresql://salvage:salvage_ci_password@127.0.0.1:5432/salvage_hub?schema=public
      WIX_API_KEY: local-mock-wix-api-key
      WIX_SITE_ID: local-mock-site-id
      WIX_ACCOUNT_ID: local-mock-account-id
      WIX_API_BASE_URL: http://127.0.0.1:4010
      SKIP_DOCKER: "1"

    steps:
      - name: Checkout repository
        uses: actions/checkout@v4

      - name: Setup pnpm
        uses: pnpm/action-setup@v4

      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: "22"
          cache: "pnpm"

      - name: Install dependencies
        run: pnpm install --frozen-lockfile

      - name: Bootstrap database environment
        run: pnpm run setup

      - name: Check formatting
        run: pnpm run format:check

      - name: Lint workspaces and scripts
        run: pnpm run lint

      - name: Typecheck workspaces
        run: pnpm run typecheck

      - name: Build workspaces
        run: pnpm run build

      - name: Run unit and infrastructure tests
        run: pnpm run test
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm exec vitest run --project infra scripts/__tests__/ci-workflows.test.ts`
Expected: PASS (`2 passed`).

- [ ] **Step 5: Commit**

```bash
git add .github/workflows/ci.yml scripts/__tests__/ci-workflows.test.ts
git commit -m "ci: add GitHub Actions workflow with pnpm caching and PostgreSQL (#4)"
```

---

### Task 2: MegaLinter Workflow & Core Configuration

**Files:**

- Create: `.github/workflows/megalinter.yml`
- Create: `.mega-linter.yml`
- Test: `scripts/__tests__/megalinter-config.test.ts`

**Interfaces:**

- Consumes:
  - Root `eslint.config.mjs`, `.prettierrc.json`, `package.json`, `pnpm-lock.yaml`
  - Tuning configs created in Task 3 (`.yamllint.yml`, `.markdownlint.json`, `.gitleaks.toml`, `.secretlintrc.json`)
- Produces:
  - `.github/workflows/megalinter.yml` with job `megalinter` (`MegaLinter`) runnable as a required GitHub branch-protection status check.
  - `.mega-linter.yml` configuring all required linters and secret scanners.

- [ ] **Step 1: Write the failing test for `.github/workflows/megalinter.yml` and `.mega-linter.yml`**

Create `scripts/__tests__/megalinter-config.test.ts`:

```ts
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const ROOT_DIR = resolve(fileURLToPath(new URL("../..", import.meta.url)));

describe("MegaLinter workflow and configuration", () => {
  it("runs MegaLinter v8 on pull_request and push to main with full git history and installed deps", () => {
    const workflow = readFileSync(resolve(ROOT_DIR, ".github/workflows/megalinter.yml"), "utf8");

    expect(workflow).toMatch(/push:\s*\n\s+branches:\s*\n\s+-\s*main/);
    expect(workflow).toMatch(/pull_request:\s*\n\s+branches:\s*\n\s+-\s*main/);
    expect(workflow).toMatch(/permissions:\s*\n\s+contents:\s*read/);
    expect(workflow).toMatch(/fetch-depth:\s*0/);
    expect(workflow).toMatch(/uses:\s*pnpm\/action-setup@v4/);
    expect(workflow).toMatch(/pnpm install --frozen-lockfile/);
    expect(workflow).toMatch(/uses:\s*oxsecurity\/megalinter@v8/);
    expect(workflow).toMatch(/uses:\s*actions\/upload-artifact@v4/);
  });

  it("enables TS/JS, JSON, YAML, Markdown, Dockerfile, and secret-scanning linters aligned with repo configs", () => {
    const config = readFileSync(resolve(ROOT_DIR, ".mega-linter.yml"), "utf8");
    const requiredLinters = [
      "TYPESCRIPT_ES",
      "JAVASCRIPT_ES",
      "JAVASCRIPT_PRETTIER",
      "JSON_JSONLINT",
      "JSON_PRETTIER",
      "YAML_YAMLLINT",
      "YAML_PRETTIER",
      "MARKDOWN_MARKDOWNLINT",
      "DOCKERFILE_HADOLINT",
      "REPOSITORY_GITLEAKS",
      "REPOSITORY_SECRETLINT",
    ];

    for (const linter of requiredLinters) {
      expect(config).toMatch(new RegExp(`-\\s*${linter}\\b`));
    }

    expect(config).toMatch(/APPLY_FIXES:\s*none/);
    expect(config).toMatch(/FILEIO_REPORTER:\s*false/);
    expect(config).toMatch(/TYPESCRIPT_ES_CONFIG_FILE:\s*eslint\.config\.mjs/);
    expect(config).toMatch(/JAVASCRIPT_ES_CONFIG_FILE:\s*eslint\.config\.mjs/);
    expect(config).toMatch(/JAVASCRIPT_PRETTIER_CONFIG_FILE:\s*\.prettierrc\.json/);
    expect(config).toMatch(/JSON_PRETTIER_CONFIG_FILE:\s*\.prettierrc\.json/);
    expect(config).toMatch(/YAML_PRETTIER_CONFIG_FILE:\s*\.prettierrc\.json/);
    expect(config).toMatch(/YAML_YAMLLINT_CONFIG_FILE:\s*\.yamllint\.yml/);
    expect(config).toMatch(/MARKDOWN_MARKDOWNLINT_CONFIG_FILE:\s*\.markdownlint\.json/);
    expect(config).toMatch(/REPOSITORY_GITLEAKS_CONFIG_FILE:\s*\.gitleaks\.toml/);
    expect(config).toMatch(/REPOSITORY_SECRETLINT_CONFIG_FILE:\s*\.secretlintrc\.json/);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm exec vitest run --project infra scripts/__tests__/megalinter-config.test.ts`
Expected: FAIL with `ENOENT: no such file or directory, open '.../.github/workflows/megalinter.yml'`.

- [ ] **Step 3: Create `.github/workflows/megalinter.yml` and `.mega-linter.yml`**

Create `.github/workflows/megalinter.yml`:

```yaml
name: MegaLinter

on:
  push:
    branches:
      - main
  pull_request:
    branches:
      - main

permissions:
  contents: read

concurrency:
  group: megalinter-${{ github.ref }}
  cancel-in-progress: true

jobs:
  megalinter:
    name: MegaLinter
    runs-on: ubuntu-latest

    steps:
      - name: Checkout repository
        uses: actions/checkout@v4
        with:
          fetch-depth: 0

      - name: Setup pnpm
        uses: pnpm/action-setup@v4

      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: "22"
          cache: "pnpm"

      - name: Install workspace dependencies for ESLint flat config
        run: pnpm install --frozen-lockfile

      - name: Run MegaLinter
        id: ml
        uses: oxsecurity/megalinter@v8
        env:
          VALIDATE_ALL_CODEBASE: ${{ github.event_name == 'push' }}
          GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}

      - name: Upload MegaLinter reports
        if: always()
        uses: actions/upload-artifact@v4
        with:
          name: megalinter-reports
          path: |
            megalinter-reports
            mega-linter.log
          if-no-files-found: ignore
```

Create `.mega-linter.yml`:

```yaml
APPLY_FIXES: none
SHOW_ELAPSED_TIME: true
FILEIO_REPORTER: false
GITHUB_COMMENT_REPORTER: false
GITHUB_STATUS_REPORTER: false

FILTER_REGEX_EXCLUDE: "(^|/)(\\.git|node_modules|dist|\\.next|\\.turbo|coverage|megalinter-reports|pnpm-lock\\.yaml)(/|$)"

ENABLE_LINTERS:
  - TYPESCRIPT_ES
  - JAVASCRIPT_ES
  - JAVASCRIPT_PRETTIER
  - JSON_JSONLINT
  - JSON_PRETTIER
  - YAML_YAMLLINT
  - YAML_PRETTIER
  - MARKDOWN_MARKDOWNLINT
  - DOCKERFILE_HADOLINT
  - REPOSITORY_GITLEAKS
  - REPOSITORY_SECRETLINT

TYPESCRIPT_ES_CONFIG_FILE: eslint.config.mjs
JAVASCRIPT_ES_CONFIG_FILE: eslint.config.mjs
JAVASCRIPT_PRETTIER_CONFIG_FILE: .prettierrc.json
JSON_PRETTIER_CONFIG_FILE: .prettierrc.json
YAML_PRETTIER_CONFIG_FILE: .prettierrc.json
YAML_YAMLLINT_CONFIG_FILE: .yamllint.yml
MARKDOWN_MARKDOWNLINT_CONFIG_FILE: .markdownlint.json
REPOSITORY_GITLEAKS_CONFIG_FILE: .gitleaks.toml
REPOSITORY_SECRETLINT_CONFIG_FILE: .secretlintrc.json
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm exec vitest run --project infra scripts/__tests__/megalinter-config.test.ts`
Expected: PASS (`2 passed`).

- [ ] **Step 5: Commit**

```bash
git add .github/workflows/megalinter.yml .mega-linter.yml scripts/__tests__/megalinter-config.test.ts
git commit -m "ci: add MegaLinter workflow and core configuration (#4)"
```

---

### Task 3: Aligned Linter & Secret-Scanner Tuning Files

**Files:**

- Create: `.yamllint.yml`
- Create: `.markdownlint.json`
- Create: `.gitleaks.toml`
- Create: `.secretlintrc.json`
- Create: `.secretlintignore`
- Modify: `.gitignore`
- Modify: `.prettierignore`
- Modify: `scripts/__tests__/megalinter-config.test.ts`

**Interfaces:**

- Consumes: Config file paths declared in `.mega-linter.yml` (Task 2) and Prettier formatting rules in `.prettierrc.json`.
- Produces:
  - `.yamllint.yml`, `.markdownlint.json`, `.gitleaks.toml`, `.secretlintrc.json`, `.secretlintignore` tuned for zero Prettier/ESLint conflicts and zero false positives on local-dev/test placeholders while strictly scanning application/package source code.
  - Updated `.gitignore` and `.prettierignore` excluding `megalinter-reports/`.

- [ ] **Step 1: Add failing tests for the tuning configs to `scripts/__tests__/megalinter-config.test.ts`**

Modify `scripts/__tests__/megalinter-config.test.ts` to add a third `it(...)` block inside `describe("MegaLinter workflow and configuration", ...)`:

```ts
it("provides aligned yamllint, markdownlint, gitleaks, secretlint, and ignore configs", () => {
  const yamllint = readFileSync(resolve(ROOT_DIR, ".yamllint.yml"), "utf8");
  expect(yamllint).toMatch(/document-start:\s*disable/);
  expect(yamllint).toMatch(/truthy:\s*disable/);

  const markdownlint = JSON.parse(
    readFileSync(resolve(ROOT_DIR, ".markdownlint.json"), "utf8"),
  ) as Record<string, unknown>;
  expect(markdownlint.MD013).toBe(false);
  expect(markdownlint.MD032).toBe(false);
  expect(markdownlint.MD033).toBe(false);
  expect(markdownlint.MD024).toEqual({ siblings_only: true });

  const gitleaks = readFileSync(resolve(ROOT_DIR, ".gitleaks.toml"), "utf8");
  expect(gitleaks).toMatch(/useDefault\s*=\s*true/);
  expect(gitleaks).toMatch(/\.env\.example/);
  expect(gitleaks).not.toMatch(/apps\//);
  expect(gitleaks).not.toMatch(/packages\//);

  const secretlint = JSON.parse(readFileSync(resolve(ROOT_DIR, ".secretlintrc.json"), "utf8")) as {
    rules: Array<{ id: string }>;
  };
  expect(secretlint.rules).toContainEqual({
    id: "@secretlint/secretlint-rule-preset-recommend",
  });

  const secretlintIgnore = readFileSync(resolve(ROOT_DIR, ".secretlintignore"), "utf8");
  expect(secretlintIgnore).toMatch(/^\.env\.example$/m);
  expect(secretlintIgnore).not.toMatch(/^apps\//m);
  expect(secretlintIgnore).not.toMatch(/^packages\//m);
  expect(secretlintIgnore).not.toMatch(/^\.github\//m);

  const gitignore = readFileSync(resolve(ROOT_DIR, ".gitignore"), "utf8");
  const prettierIgnore = readFileSync(resolve(ROOT_DIR, ".prettierignore"), "utf8");
  expect(gitignore).toMatch(/^megalinter-reports\/$/m);
  expect(prettierIgnore).toMatch(/^megalinter-reports\/$/m);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm exec vitest run --project infra scripts/__tests__/megalinter-config.test.ts`
Expected: FAIL with `ENOENT: no such file or directory, open '.../.yamllint.yml'`.

- [ ] **Step 3: Create tuning config files and update `.gitignore` / `.prettierignore`**

Create `.yamllint.yml`:

```yaml
extends: default

rules:
  document-start: disable
  truthy: disable
  line-length:
    max: 120
    allow-non-breakable-words: true
    allow-non-breakable-inline-mappings: true
  indentation:
    spaces: 2
    indent-sequences: consistent
  comments:
    min-spaces-from-content: 1
```

Create `.markdownlint.json`:

```json
{
  "default": true,
  "MD013": false,
  "MD024": {
    "siblings_only": true
  },
  "MD032": false,
  "MD033": false,
  "MD041": false
}
```

Create `.gitleaks.toml`:

```toml
title = "Salvage Hub Gitleaks Configuration"

[extend]
useDefault = true

[allowlist]
description = "Allow documented non-secret local development and CI mock placeholders"
paths = [
  '''^\.env\.example$''',
  '''^pnpm-lock\.yaml$''',
  '''^scripts/__tests__/.*\.test\.ts$''',
  '''^plans/.*\.md$''',
]
regexes = [
  '''salvage_local_dev_password''',
  '''salvage_ci_password''',
  '''local-mock-wix-api-key''',
]
```

Create `.secretlintrc.json`:

```json
{
  "rules": [
    {
      "id": "@secretlint/secretlint-rule-preset-recommend"
    }
  ]
}
```

Create `.secretlintignore`:

```text
.env.example
pnpm-lock.yaml
scripts/__tests__/**
plans/**
```

Update `.gitignore` (append under `# Test & coverage` or at bottom):

```gitignore
# MegaLinter
megalinter-reports/
mega-linter.log
```

Update `.prettierignore` (append):

```text
megalinter-reports/
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm exec vitest run --project infra scripts/__tests__/megalinter-config.test.ts`
Expected: PASS (`3 passed`).

- [ ] **Step 5: Commit**

```bash
git add .yamllint.yml .markdownlint.json .gitleaks.toml .secretlintrc.json .secretlintignore .gitignore .prettierignore scripts/__tests__/megalinter-config.test.ts
git commit -m "ci: tune MegaLinter, yamllint, markdownlint, and secret scanner configs (#4)"
```

---

### Task 4: Full Verification Gate (Format, Lint, Typecheck, Build, Test)

**Files:**

- Modify (only if formatting adjustments are needed on Issue #4 files): `.github/workflows/*.yml`, `.mega-linter.yml`, `.yamllint.yml`, `.markdownlint.json`, `.secretlintrc.json`, `scripts/__tests__/*.test.ts`, `plans/2026-12-09-issue-4-ci-megalinter.md`

**Interfaces:**

- Consumes: All root verification scripts in `package.json` and all Issue #4 workflow/linter configs from Tasks 1–3.
- Produces: Verified clean branch ready for PR against `main`.

- [ ] **Step 1: Run Prettier format check across the repository**

Run: `pnpm run format:check`
If any Issue #4 files need formatting, run `pnpm exec prettier --write` specifically on those Issue #4 files (do NOT modify or stage `README.md`), then re-run `pnpm run format:check`.
Expected: `All matched files use Prettier code style!`

- [ ] **Step 2: Run full CI verification sequence locally**

Run:

```bash
pnpm run lint
pnpm run typecheck
pnpm run build
pnpm run test
```

Expected:

- `pnpm run lint`: Exit `0` (all 7 workspaces + `scripts/`)
- `pnpm run typecheck`: Exit `0` (`11 successful, 11 total`)
- `pnpm run build`: Exit `0` (`7 successful, 7 total`)
- `pnpm run test`: Exit `0` (`7/7` workspace tests + `6/6` infra test files, `18/18` infra tests passing)

- [ ] **Step 3: Commit any formatting fixes (if any) and verify clean git status**

If formatting touched any Issue #4 files, commit them:

```bash
git add -u -- .github .mega-linter.yml .yamllint.yml .markdownlint.json .secretlintrc.json scripts/__tests__ plans/2026-12-09-issue-4-ci-megalinter.md
git commit -m "style(ci): format Issue #4 workflow and linter configs (#4)"
```

Verify `git status -sb` shows no unintended staged/unstaged changes (only the user's preserved `README.md` edit).
