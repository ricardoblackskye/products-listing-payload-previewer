import { dirname, resolve } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { applyEnvDefaults } from "./lib/env.mjs";
import { installOutboundNetworkGuard, isLoopbackUrl } from "./lib/network-guard.mjs";

const ROOT_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..");

applyEnvDefaults(ROOT_DIR, process.env);

if (process.env.ALLOW_OUTBOUND_NETWORK !== "1") {
  if (process.env.WIX_API_BASE_URL && !isLoopbackUrl(process.env.WIX_API_BASE_URL)) {
    throw new Error(
      `WIX_API_BASE_URL must target localhost/@salvage/wix-mock during tests (got: ${process.env.WIX_API_BASE_URL}).`,
    );
  }

  installOutboundNetworkGuard(globalThis);
}
