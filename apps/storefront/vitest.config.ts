import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    name: "@salvage/storefront",
    include: ["src/**/*.test.ts", "src/**/*.test.tsx"],
    setupFiles: ["../../scripts/vitest.setup.mjs"],
  },
});
