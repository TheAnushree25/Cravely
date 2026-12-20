import { describe, expect, it } from "vitest";
import { cafeHome, cafeNav, currentItem, platformNav } from "./nav";

const links = (groups) => groups.flatMap((g) => g.items.map((i) => i.href));

describe("café menu", () => {
  it("gives an owner everything the café has", () => {
    const all = links(cafeNav({ role: "owner", pos: true }));
    for (const h of ["/admin", "/admin/pos", "/admin/pos/settings", "/admin/subscription", "/admin/analytics/branches"]) expect(all).toContain(h);
    expect(links(cafeNav({ role: "owner" }))).not.toContain("/admin/pos");
  });
  it("leaves a cashier with orders, kitchen, till and what's sold out", () => {
    expect(links(cafeNav({ role: "cashier", pos: true }))).toEqual(["/admin/orders", "/admin/kot", "/admin/pos", "/admin/pos/shift", "/admin/orders/all", "/admin/menu/availability"]);
  });
  it("shows a suspended café only its plan and support", () => {
    expect(links(cafeNav({ role: "owner", pos: true, suspended: true }))).toEqual(["/admin/subscription", "/admin/support"]);
    expect(links(cafeNav({ role: "cashier", suspended: true }))).toEqual([]);
  });
  it("starts everyone on a page they may open", () => {
    expect(cafeHome({ role: "owner" })).toBe("/admin");
    expect(cafeHome({ role: "cashier", pos: true })).toBe("/admin/pos");
    expect(cafeHome({ role: "cashier" })).toBe("/admin/orders");
    expect(cafeHome({ role: "manager", suspended: true })).toBe("/admin/support");
  });
  it("marks the closest entry", () => {
    const nav = cafeNav({ role: "owner", pos: true });
    expect(currentItem(nav, "/admin")).toBe("/admin");
    expect(currentItem(nav, "/admin/pos/day-end")).toBe("/admin/pos/day-end");
    expect(currentItem(nav, "/admin/branches/abc")).toBe("/admin/branches");
    expect(currentItem(nav, "/admin/search")).toBe("/admin"); // has no entry of its own
  });
});

describe("platform menu", () => {
  it("follows each role's grants", () => {
    expect(links(platformNav("owner"))).toContain("/super/settings");
    expect(links(platformNav("finance"))).toEqual(["/super", "/super/analytics", "/super/cafes", "/super/billing", "/super/plans", "/super/audit", "/guide"]);
    expect(links(platformNav("support"))).not.toContain("/super/leads");
    expect(links(platformNav(null))).toEqual(["/super", "/guide"]);
  });
});
