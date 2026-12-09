import { describe, expect, it } from "vitest";
import { UI_PACKAGE_INFO } from "./index.js";

describe("@salvage/ui placeholder", () => {
  it("exports workspace package info", () => {
    expect(UI_PACKAGE_INFO.name).toBe("@salvage/ui");
    expect(UI_PACKAGE_INFO.ready).toBe(true);
  });
});
