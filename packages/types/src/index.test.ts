import { describe, expect, it } from "vitest";
import { TYPES_PACKAGE_INFO, parseListing, skuToWixHandle, validateForWixSync } from "./index.js";

describe("@salvage/types public exports", () => {
  it("exports workspace package info and validation/helper entrypoints", () => {
    expect(TYPES_PACKAGE_INFO).toEqual({
      name: "@salvage/types",
      ready: true,
    });
    expect(typeof parseListing).toBe("function");
    expect(typeof validateForWixSync).toBe("function");
    expect(skuToWixHandle("ANT-001")).toBe("ant-001");
  });
});
