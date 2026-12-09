import { describe, expect, it } from "vitest";
import { WIX_CLIENT_PACKAGE_INFO } from "./index.js";

describe("@salvage/wix-client placeholder", () => {
  it("exports workspace package info", () => {
    expect(WIX_CLIENT_PACKAGE_INFO.name).toBe("@salvage/wix-client");
    expect(WIX_CLIENT_PACKAGE_INFO.ready).toBe(true);
  });
});
