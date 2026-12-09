import { describe, expect, it } from "vitest";
import { TYPES_PACKAGE_INFO } from "./index.js";

describe("@salvage/types placeholder", () => {
  it("exports workspace package info", () => {
    expect(TYPES_PACKAGE_INFO).toEqual({
      name: "@salvage/types",
      ready: true,
    });
  });
});
