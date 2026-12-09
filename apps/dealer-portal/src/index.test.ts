import { describe, expect, it } from "vitest";
import { DEALER_PORTAL_APP_INFO } from "./index.js";

describe("@salvage/dealer-portal placeholder", () => {
  it("resolves workspace dependencies", () => {
    expect(DEALER_PORTAL_APP_INFO).toEqual({
      name: "@salvage/dealer-portal",
      ready: true,
    });
  });
});
