import { describe, expect, it, vi } from "vitest";
import { installOutboundNetworkGuard, isLoopbackUrl } from "../lib/network-guard.mjs";

describe("scripts/lib/network-guard.mjs", () => {
  it("recognizes localhost and loopback URLs as local", () => {
    expect(isLoopbackUrl("http://127.0.0.1:4010/stores/v3/products")).toBe(true);
    expect(isLoopbackUrl("http://localhost:3000/api/health")).toBe(true);
    expect(isLoopbackUrl("http://[::1]:4010/health")).toBe(true);
    expect(isLoopbackUrl(new URL("http://sub.localhost:4010/items"))).toBe(true);
  });

  it("rejects external hostnames as non-loopback", () => {
    expect(isLoopbackUrl("https://www.wixapis.com/stores/v3/products")).toBe(false);
    expect(isLoopbackUrl("https://example.com")).toBe(false);
    expect(isLoopbackUrl("http://192.168.1.50:4010")).toBe(false);
  });

  it("handles nullish and malformed inputs without throwing", async () => {
    expect(isLoopbackUrl(null as unknown as string)).toBe(false);
    expect(isLoopbackUrl(undefined as unknown as string)).toBe(false);
    expect(isLoopbackUrl({} as unknown as Request)).toBe(false);
    expect(isLoopbackUrl("not-a-valid-url")).toBe(false);

    const mockFetch = vi.fn(async () => new Response("ok", { status: 200 }));
    const target = { fetch: mockFetch as unknown as typeof fetch };
    const restore = installOutboundNetworkGuard(target);

    await expect(target.fetch(null as unknown as string)).rejects.toThrow(
      /Outbound network call blocked in test mode/,
    );
    await expect(target.fetch(undefined as unknown as string)).rejects.toThrow(
      /Outbound network call blocked in test mode/,
    );
    await expect(target.fetch({} as unknown as Request)).rejects.toThrow(
      /Outbound network call blocked in test mode/,
    );
    expect(mockFetch).not.toHaveBeenCalled();

    restore();
  });

  it("blocks outbound fetch calls while allowing loopback requests and restores cleanly", async () => {
    const mockFetch = vi.fn(async () => new Response("ok", { status: 200 }));
    const target = { fetch: mockFetch as unknown as typeof fetch };

    const restore = installOutboundNetworkGuard(target);

    await expect(target.fetch("https://www.wixapis.com/stores/v3/products")).rejects.toThrow(
      /Outbound network call blocked in test mode/,
    );
    expect(mockFetch).not.toHaveBeenCalled();

    const response = await target.fetch("http://127.0.0.1:4010/health");
    expect(response.status).toBe(200);
    expect(mockFetch).toHaveBeenCalledTimes(1);

    restore();
    expect(target.fetch).toBe(mockFetch);
  });
});
