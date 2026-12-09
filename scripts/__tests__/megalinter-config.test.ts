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
    expect(gitleaks).toMatch(/\\\.env\\\.example/);
    expect(gitleaks).not.toMatch(/apps\//);
    expect(gitleaks).not.toMatch(/packages\//);

    const secretlint = JSON.parse(
      readFileSync(resolve(ROOT_DIR, ".secretlintrc.json"), "utf8"),
    ) as {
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
});
