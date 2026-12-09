import { describe, expect, it } from "vitest";
import { STOREFRONT_APP_INFO } from "./index.js";

describe("@salvage/storefront placeholder", () => {
  it("resolves workspace dependencies", () => {
    expect(STOREFRONT_APP_INFO).toEqual({
      name: "@salvage/storefront",
      ready: true,
    });
  });
});
