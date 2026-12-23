import { describe, expect, it } from "vitest";
import { placeFor } from "./routes";

const go = (kind, path) => { const p = placeFor(kind, path); return p.to ? `${p.go} ${p.to}` : p.go; };

describe("pages by address", () => {
  it("opens a café's own pages, and its menu at the front door", () => {
    expect(go("cafe", "/")).toBe("rewrite /menu");
    expect(go("cafe", "/admin/orders")).toBe("next");
    expect(go("cafe", "/api/orders")).toBe("next");
  });
  it("keeps the platform console off café addresses", () => {
    expect(go("cafe", "/super/cafes")).toBe("rewrite /unknown-host");
    expect(go("cafe", "/api/super/tenants")).toBe("refuse");
    expect(go("cafe", "/superb")).toBe("next"); // only looks alike
  });
  it("opens nothing but the console on the platform address", () => {
    expect(go("platform", "/")).toBe("redirect /super");
    expect(go("platform", "/menu")).toBe("redirect /super");
    expect(go("platform", "/login")).toBe("redirect /super/login");
    expect(go("platform", "/console/leads")).toBe("redirect /super/leads");
    expect(go("platform", "/api/super/leads")).toBe("next");
    expect(go("platform", "/api/orders")).toBe("refuse");
  });
  it("asks which café on the public website", () => {
    expect(go("apex", "/")).toBe("next");
    expect(go("apex", "/demo")).toBe("next");
    expect(go("apex", "/login")).toBe("rewrite /find-cafe");
    expect(go("apex", "/admin")).toBe("rewrite /find-cafe");
    expect(go("apex", "/api/enquiry")).toBe("next");
  });
  it("refuses an address that isn't ours, but still answers health checks", () => {
    expect(go("unknown", "/")).toBe("rewrite /unknown-host");
    expect(go("unknown", "/api/menu")).toBe("refuse");
    expect(go("unknown", "/api/health")).toBe("next");
    expect(go("unknown", "/api/cron/tick")).toBe("next");
  });
  it("has both consoles on a developer's PC", () => {
    expect(go("demo", "/super")).toBe("next");
    expect(go("demo", "/admin")).toBe("next");
    expect(go("demo", "/")).toBe("rewrite /menu");
    expect(go("demo", "/for-cafes")).toBe("rewrite /");
    expect(go("cafe", "/for-cafes")).toBe("next");
  });
});
