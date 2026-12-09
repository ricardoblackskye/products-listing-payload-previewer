import { copyFileSync, existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import process from "node:process";

/**
 * Parse .env file content into key/value pairs.
 * @param {string} content
 * @returns {Record<string, string>}
 */
export function parseEnvContent(content) {
  /** @type {Record<string, string>} */
  const result = {};

  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) {
      continue;
    }

    const eqIndex = line.indexOf("=");
    if (eqIndex <= 0) {
      continue;
    }

    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();

    if (
      value.length >= 2 &&
      ((value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'")))
    ) {
      value = value.slice(1, -1);
    }

    result[key] = value;
  }

  return result;
}

/**
 * Copy .env.example to .env if .env does not already exist.
 * @param {string} rootDir
 * @returns {{ created: boolean; envPath: string }}
 */
export function ensureEnvFile(rootDir) {
  const envPath = resolve(rootDir, ".env");
  const examplePath = resolve(rootDir, ".env.example");

  if (existsSync(envPath)) {
    return { created: false, envPath };
  }

  if (!existsSync(examplePath)) {
    throw new Error(`Missing .env.example at ${examplePath}`);
  }

  copyFileSync(examplePath, envPath);
  return { created: true, envPath };
}

/**
 * Apply defaults from .env (falling back to .env.example) into targetEnv
 * without overwriting already-populated environment variables.
 * @param {string} rootDir
 * @param {Record<string, string | undefined>} [targetEnv]
 * @returns {Record<string, string>}
 */
export function applyEnvDefaults(rootDir, targetEnv = process.env) {
  const envPath = resolve(rootDir, ".env");
  const examplePath = resolve(rootDir, ".env.example");
  const sourcePath = existsSync(envPath) ? envPath : existsSync(examplePath) ? examplePath : null;

  /** @type {Record<string, string>} */
  const applied = {};
  if (!sourcePath) {
    return applied;
  }

  const parsed = parseEnvContent(readFileSync(sourcePath, "utf8"));
  for (const [key, value] of Object.entries(parsed)) {
    if (targetEnv[key] === undefined || targetEnv[key] === "") {
      targetEnv[key] = value;
      applied[key] = value;
    }
  }

  return applied;
}
