import { afterEach, describe, expect, it, vi } from "vitest";
import { cafeOrigin, hostnameOf, localHostsAllowed, parseHost, safeLocalPath, safeReturnUrl } from "./hosts";

const opts = { baseDomain: "shoku.maplestudios.co.in", platformHost: "super.shoku.maplestudios.co.in" };

afterEach(() => vi.unstubAllEnvs());

describe("host parsing", () => {
  it("reads an exact café host", () => {
    expect(parseHost("cbtl.shoku.maplestudios.co.in", opts)).toMatchObject({ kind: "cafe", slug: "cbtl" });
  });
  it("keeps the apex as marketing", () => {
    expect(parseHost("shoku.maplestudios.co.in", opts).kind).toBe("apex");
  });
  it("isolates the platform host", () => {
    expect(parseHost("super.shoku.maplestudios.co.in", opts).kind).toBe("platform");
  });
  it("rejects nested, reserved and unknown hosts", () => {
    expect(parseHost("a.b.shoku.maplestudios.co.in", opts).kind).toBe("unknown");
    expect(parseHost("admin.shoku.maplestudios.co.in", opts).kind).toBe("unknown");
    expect(parseHost("evil.example", opts).kind).toBe("unknown");
    expect(parseHost("8.8.8.8", opts).kind).toBe("unknown");
  });
  it("treats this computer and its own network as the demo café", () => {
    for (const h of ["localhost:3000", "127.0.0.1", "[::1]:3000", "192.168.1.20:3000", "10.0.0.4", "172.20.1.1"]) {
      expect(parseHost(h, opts).kind, h).toBe("demo");
    }
    expect(parseHost("172.32.0.1", opts).kind).toBe("unknown");
  });
  it("refuses local addresses on a live site, whatever the Host header says", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXTAUTH_URL", "https://shoku.maplestudios.co.in");
    expect(localHostsAllowed()).toBe(false);
    expect(parseHost("localhost", opts).kind).toBe("unknown");
    expect(parseHost("192.168.1.20", opts).kind).toBe("unknown");
    expect(parseHost("super.localhost", opts).kind).toBe("unknown");
    vi.stubEnv("NEXTAUTH_URL", "http://localhost:3000");
    expect(parseHost("localhost:3000", opts).kind).toBe("demo");
    vi.stubEnv("NEXTAUTH_URL", "");
    expect(localHostsAllowed()).toBe(false);
  });
  it("drops the port, including after an IPv6 address", () => {
    expect(hostnameOf("Localhost:3000")).toBe("localhost");
    expect(hostnameOf("[::1]:3000")).toBe("[::1]");
  });
  it("builds a café's own address", () => {
    vi.stubEnv("BASE_DOMAIN", "cafes.example");
    expect(cafeOrigin("alpha", "super.cafes.example")).toBe("https://alpha.cafes.example");
    expect(cafeOrigin("alpha", "localhost:3000")).toBe("http://alpha.localhost:3000");
    expect(cafeOrigin("alpha", "super.localhost:3000")).toBe("http://alpha.localhost:3000");
  });
  it("opens every café on a developer's PC, but not on a live site", () => {
    expect(parseHost("bluetokai.localhost:3000", opts)).toMatchObject({ kind: "cafe", slug: "bluetokai" });
    expect(parseHost("bluetokai.localhost:3000", { ...opts, allowLocal: false }).kind).toBe("unknown");
  });
  it("returns people to our own addresses only", () => {
    vi.stubEnv("BASE_DOMAIN", "cafes.example");
    vi.stubEnv("PLATFORM_HOST", "super.cafes.example");
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXTAUTH_URL", "https://cafes.example");
    const base = "https://cafes.example";
    expect(safeReturnUrl("/menu", base)).toBe("https://cafes.example/menu");
    expect(safeReturnUrl("https://alpha.cafes.example/rewards?x=1", base)).toBe("https://alpha.cafes.example/rewards?x=1");
    for (const bad of ["http://alpha.cafes.example/", "https://evil.example", "https://cafes.example.evil.example", "https://me:pw@alpha.cafes.example", "javascript:alert(1)", "//evil.example", "http://localhost/x", ""]) {
      expect(safeReturnUrl(bad, base), bad).toBe(base);
    }
  });
  it("serves the default café on a single Vercel hostname", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXTAUTH_URL", "https://cravely.vercel.app");
    vi.stubEnv("VERCEL_URL", "cravely-git-main.vercel.app");
    vi.stubEnv("BASE_DOMAIN", "shoku.maplestudios.co.in");
    vi.stubEnv("PLATFORM_HOST", "super.shoku.maplestudios.co.in");
    expect(parseHost("cravely.vercel.app", opts)).toMatchObject({ kind: "demo", slug: "cbtl" });
    expect(parseHost("cravely-git-main.vercel.app", opts)).toMatchObject({ kind: "demo", slug: "cbtl" });
    expect(parseHost("evil.example", opts).kind).toBe("unknown");
    expect(parseHost("shoku.maplestudios.co.in", opts).kind).toBe("apex");
    expect(parseHost("cbtl.shoku.maplestudios.co.in", opts).kind).toBe("cafe");
    expect(cafeOrigin("cbtl", "cravely.vercel.app")).toBe("https://cravely.vercel.app");
  });
  it("allows only local return paths", () => {
    expect(safeLocalPath("/admin")).toBe("/admin");
    expect(safeLocalPath("https://evil.example")).toBe("/");
    expect(safeLocalPath("//evil")).toBe("/");
    expect(safeLocalPath("/\\evil")).toBe("/");
    expect(safeLocalPath("/\tevil")).toBe("/");
  });
});
