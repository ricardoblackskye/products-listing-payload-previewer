import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    name: "@salvage/wix-client",
    include: ["src/**/*.test.ts"],
    setupFiles: ["../../scripts/vitest.setup.mjs"],
  },
});
