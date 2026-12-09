import { describe, expect, it } from "vitest";
import { DB_PACKAGE_INFO } from "./index.js";

describe("@salvage/db placeholder", () => {
  it("exports workspace package info", () => {
    expect(DB_PACKAGE_INFO.name).toBe("@salvage/db");
    expect(DB_PACKAGE_INFO.ready).toBe(true);
  });
});
