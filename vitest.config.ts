import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: [
      "apps/*",
      "packages/*",
      {
        test: {
          name: "infra",
          include: ["scripts/__tests__/**/*.test.ts"],
        },
      },
    ],
  },
});
