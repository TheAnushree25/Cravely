import { describe, expect, it } from "vitest";
import { RESERVED } from "@/modules/access/hosts";
import { missingToOpen, readNewCafe, slugProblem, suggestSlug, toDo } from "./cafeRules";

describe("a café's web address", () => {
  it("takes letters, digits and single hyphens, 3 to 30 of them", () => {
    for (const good of ["abc", "cafe-9", "9to5", "a".repeat(30)]) expect(slugProblem(good), good).toBeNull();
    for (const bad of ["", "ab", "a".repeat(31), "-abc", "abc-", "a--b", "xn--caf-dma", "café", "my_cafe", "my cafe", "Brew", "a.b", "abc/"]) expect(slugProblem(bad), bad).toBeTruthy();
  });

  it("never gives away an address the platform uses itself", () => {
    for (const name of RESERVED) expect(slugProblem(name), name).toBeTruthy();
  });

  it("suggests one that can be used, or nothing", () => {
    expect(suggestSlug("Café Brew & Bloom")).toBe("cafe-brew-bloom");
    expect(suggestSlug("  Priya's Adda, Co. ")).toBe("priyas-adda-co");
    expect(suggestSlug("चाय")).toBe("");
    expect(slugProblem(suggestSlug("The Very Long Name Of A Café-In Bengaluru"))).toBeNull();
  });
});

describe("the form for a new café", () => {
  const form = {
    name: " Brew  Bloom ", slug: " Brew-Bloom ", address: "12 Park Street", planCode: "growth", trialDays: "14", tables: 6, brandHex: "#761631", darkHex: "#4A0E1F",
    menu: "starter", ownerName: "Asha Rao", ownerEmail: "Asha@Brew.in",
  };
  const problemWith = (change) => { try { readNewCafe({ ...form, ...change }); return null; } catch (e) { return e.extra?.field; } };

  it("tidies what was typed and leaves out what it doesn't know", () => {
    const spec = readNewCafe({ ...form, status: "active", id: "x", posEnabled: true, csv: "left over from another choice" });
    expect(spec).toMatchObject({ slug: "brew-bloom", ownerEmail: "asha@brew.in", trialDays: 14, cycle: "monthly", csv: "", leadId: null });
    expect(Object.keys(spec)).not.toEqual(expect.arrayContaining(["status"]));
    expect(spec).not.toHaveProperty("id");
    expect(spec).not.toHaveProperty("posEnabled");
  });

  it("points at the field that is wrong", () => {
    expect(problemWith({})).toBeNull();
    expect(problemWith({ name: "  " })).toBe("name");
    expect(problemWith({ planCode: "" })).toBe("planCode");
    expect(problemWith({ trialDays: 91 })).toBe("trialDays");
    expect(problemWith({ tables: 2.5 })).toBe("tables");
    expect(problemWith({ brandHex: "red; background: url(x)" })).toBe("brandHex");
    expect(problemWith({ darkHex: "#ffee00" })).toBe("darkHex"); // white words on yellow can't be read
    expect(problemWith({ menu: "constructor" })).toBe("menu");
    expect(problemWith({ menu: "csv", csv: " " })).toBe("menu");
    expect(problemWith({ ownerEmail: "asha@brew" })).toBe("ownerEmail");
    expect(problemWith({ slug: "admin" })).toBe("slug");
  });
});

describe("what a café needs", () => {
  const owner = { name: "Asha Rao", status: "active", linkUntil: null };
  const now = new Date("2026-12-20T06:00:00Z");
  const ids = (cafe) => toDo({ state: "active", owner, lastOrderAt: now, ...cafe }, now).map((t) => t.id);

  it("can't open without an outlet, a dish and an owner who has signed in", () => {
    expect(missingToOpen({ outlets: 1, dishes: 3, owner })).toEqual([]);
    expect(missingToOpen({ outlets: 0, dishes: 0, owner: { ...owner, status: "invited" } })).toHaveLength(3);
    expect(missingToOpen({ outlets: 1, dishes: 1, owner: null })).toHaveLength(1);
  });

  it("says nothing when nothing is wrong", () => expect(ids({ outlets: 1, dishes: 12 })).toEqual([]));

  it("notices an empty menu and a missing outlet", () => expect(ids({ outlets: 0, dishes: 0 })).toEqual(["outlet", "menu"]));

  it("puts money and waiting people first", () => {
    const unpaid = { overduePaise: 118_000, since: "2026-12-01T00:00:00Z" };
    expect(ids({ unpaid, tickets: { open: 2, late: 1 }, trialEndsAt: "2026-12-19T00:00:00Z", lastOrderAt: "2026-12-01T00:00:00Z" })).toEqual(["unpaid", "tickets", "trial", "quiet"]);
    expect(ids({ state: "suspended", unpaid, lastOrderAt: null })).toEqual(["unpaid"]);
  });

  it("warns about a trial only in its last three days", () => {
    expect(ids({ trialEndsAt: "2026-12-24T00:00:00Z" })).toEqual([]);
    expect(ids({ trialEndsAt: "2026-12-22T00:00:00Z" })).toEqual(["trial"]);
  });

  it("doesn't expect orders from a café that isn't open", () => {
    expect(ids({ state: "onboarding", lastOrderAt: null, openedAt: null })).toEqual([]);
    expect(ids({ lastOrderAt: null, openedAt: "2026-12-01T00:00:00Z" })).toEqual(["quiet"]);
  });
});
