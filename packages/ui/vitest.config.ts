import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    name: "@salvage/ui",
    environment: "jsdom",
    include: ["src/**/*.test.ts", "src/**/*.test.tsx"],
    setupFiles: ["../../scripts/vitest.setup.mjs", "./src/test-setup.ts"],
  },
});
