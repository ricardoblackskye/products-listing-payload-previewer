import { WixCatalogModeSchema } from "@salvage/types";
import { createWixMockServer } from "./server.js";

function parseNonNegativeInt(raw: string | undefined, fallback: number): number {
  if (!raw) {
    return fallback;
  }
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isInteger(parsed) || parsed < 0) {
    throw new Error(`Invalid numeric env value: "${raw}"`);
  }
  return parsed;
}

async function main() {
  const host = process.env.WIX_MOCK_HOST?.trim() || "127.0.0.1";
  const port = parseNonNegativeInt(process.env.WIX_MOCK_PORT, 4010);
  const modeInput = process.env.WIX_MOCK_CATALOG_MODE?.trim() || "V3";
  const mode = WixCatalogModeSchema.parse(modeInput);
  const throttle429Count = parseNonNegativeInt(process.env.WIX_MOCK_THROTTLE_429_COUNT, 0);

  const mockServer = createWixMockServer({
    host,
    port,
    mode,
    throttle429Count,
  });

  const info = await mockServer.start(port, host);
  console.log(
    `[wix-mock] Listening on ${info.baseUrl} (mode=${mode}, throttle429Count=${throttle429Count})`,
  );

  const shutdown = () => {
    console.log("[wix-mock] Shutting down...");
    void mockServer.stop().finally(() => {
      process.exit(0);
    });
  };

  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
}

main().catch((error: unknown) => {
  console.error(
    `[wix-mock] Startup failed: ${error instanceof Error ? error.message : String(error)}`,
  );
  process.exit(1);
});
