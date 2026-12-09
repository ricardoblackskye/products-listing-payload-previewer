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
