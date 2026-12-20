import { afterEach, describe, it, expect, vi } from "vitest";
import { rateLimit, clientIp } from "./rateLimit.js";

afterEach(() => vi.unstubAllEnvs());

describe("rateLimit", () => {
  it("allows requests up to the limit, then blocks", () => {
    const key = "test:allow-block";
    expect(rateLimit(key, { limit: 2, windowMs: 10_000 }).ok).toBe(true);
    expect(rateLimit(key, { limit: 2, windowMs: 10_000 }).ok).toBe(true);
    const blocked = rateLimit(key, { limit: 2, windowMs: 10_000 });
    expect(blocked.ok).toBe(false);
    expect(blocked.retryAfter).toBeGreaterThan(0);
  });
  it("tracks separate keys independently", () => {
    expect(rateLimit("test:a", { limit: 1, windowMs: 10_000 }).ok).toBe(true);
    expect(rateLimit("test:b", { limit: 1, windowMs: 10_000 }).ok).toBe(true);
  });
});

describe("clientIp", () => {
  it("believes only the address our own proxy added", () => {
    expect(clientIp({ headers: { "x-forwarded-for": "1.2.3.4, 5.6.7.8" } })).toBe("5.6.7.8");
  });
  it("counts one more step in when two proxies of ours are in front", () => {
    vi.stubEnv("TRUSTED_PROXIES", "2");
    expect(clientIp({ headers: { "x-forwarded-for": "6.6.6.6, 1.2.3.4, 5.6.7.8" } })).toBe("1.2.3.4");
    expect(clientIp({ headers: { "x-forwarded-for": "1.2.3.4" } })).toBe("1.2.3.4");
  });
  it("supports Headers-style get()", () => {
    const headers = new Map([["x-forwarded-for", "9.9.9.9"]]);
    expect(clientIp({ headers })).toBe("9.9.9.9");
  });
  it("falls back to x-real-ip, then to 'unknown'", () => {
    expect(clientIp({ headers: { "x-real-ip": "4.4.4.4" } })).toBe("4.4.4.4");
    expect(clientIp({ headers: {} })).toBe("unknown");
  });
});
