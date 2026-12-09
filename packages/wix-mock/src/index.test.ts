import { describe, expect, it } from "vitest";
import { WIX_MOCK_PACKAGE_INFO } from "./index.js";

describe("@salvage/wix-mock placeholder", () => {
  it("exports workspace package info", () => {
    expect(WIX_MOCK_PACKAGE_INFO.name).toBe("@salvage/wix-mock");
    expect(WIX_MOCK_PACKAGE_INFO.ready).toBe(true);
  });
});
