import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    name: "@salvage/ui",
    include: ["src/**/*.test.ts"],
    setupFiles: ["../../scripts/vitest.setup.mjs"],
  },
});
