import { describe, expect, it } from "vitest";
import { can, capsFor, CAPS, isStaffRole, normaliseRole, platformAreas, platformCan, platformGrant, PLATFORM_ROLES } from "./rules";

describe("café roles", () => {
  it("lets the owner do everything", () => {
    for (const cap of Object.keys(CAPS)) expect(can("owner", cap), cap).toBe(true);
  });
  it("keeps money and prices away from managers and cashiers", () => {
    for (const cap of ["menu.write", "staff.manage", "branch.fiscal", "customers.points", "subscription", "till.settings"]) {
      expect(can("manager", cap), cap).toBe(false);
      expect(can("cashier", cap), cap).toBe(false);
    }
  });
  it("needs a manager to void a bill or bring an item back", () => {
    expect(can("cashier", "till.void")).toBe(false);
    expect(can("cashier", "menu.availability")).toBe(false);
    expect(can("cashier", "menu.availability.off")).toBe(true);
    expect(can("manager", "till.void")).toBe(true);
  });
  it("gives customers and unknown roles nothing", () => {
    expect(capsFor("customer")).toEqual([]);
    expect(can(undefined, "orders.view")).toBe(false);
    expect(can("owner", "no.such.thing")).toBe(false);
  });
  it("maps older accounts", () => {
    expect(normaliseRole("staff")).toBe("manager");
    expect(normaliseRole("admin")).toBe("owner");
    expect(isStaffRole("customer")).toBe(false);
  });
});

describe("platform team", () => {
  it("keeps billing from operations and settings from everyone but the owner", () => {
    expect(platformGrant("ops", "billing")).toBe("none");
    for (const r of PLATFORM_ROLES.filter((x) => x !== "owner")) expect(platformCan(r, "settings"), r).toBe(false);
  });
  it("lets view-only look but never change", () => {
    expect(platformCan("readonly", "billing")).toBe(true);
    expect(platformCan("readonly", "billing", true)).toBe(false);
  });
  it("gives an account without a role, or with a made-up one, nothing", () => {
    for (const r of [null, undefined, "", "boss", "constructor", "__proto__"]) {
      expect(platformCan(r, "analytics"), String(r)).toBe(false);
      expect(platformAreas(r), String(r)).toEqual({});
    }
  });
});
