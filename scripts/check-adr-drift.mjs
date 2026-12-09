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
