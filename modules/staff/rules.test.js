import { describe, expect, it } from "vitest";
import { nextSteps, whyNot } from "./rules";

const owner = { staff: { id: "o", role: "owner" }, branchIds: null };
const manager = { staff: { id: "m", role: "manager" }, branchIds: ["b1", "b2"] };
const cashier = { staff: { id: "c", role: "cashier" }, branchIds: ["b1"] };
const person = (over) => ({ id: "x", role: "cashier", status: "active", branchIds: ["b1"], ...over });

describe("changing the team", () => {
  it("lets an owner change managers and cashiers, but no owner", () => {
    expect(whyNot(owner, person())).toBe(null);
    expect(whyNot(owner, person({ role: "manager" }))).toBe(null);
    expect(whyNot(owner, person({ role: "owner" }))).toMatch(/owner/);
    expect(whyNot(owner, person({ role: "admin" }))).toMatch(/owner/); // the old name for owners
  });
  it("keeps managers to cashiers at their own outlets", () => {
    expect(whyNot(manager, person())).toBe(null);
    expect(whyNot(manager, person({ role: "manager" }))).toMatch(/cashiers/);
    expect(whyNot(manager, person({ branchIds: ["b3"] }))).toMatch(/outlet/);
    expect(whyNot(manager, person({ branchIds: ["b1", "b3"] }))).toMatch(/outlet/);
    expect(whyNot(manager, person({ branchIds: [] }))).toMatch(/outlet/);
  });
  it("gives cashiers nothing, and nobody power over themselves", () => {
    expect(whyNot(cashier, person())).toBeTruthy();
    expect(whyNot(owner, person({ id: "o", role: "owner" }))).toMatch(/own account/);
    expect(nextSteps(owner, person({ id: "o", role: "owner" }))).toEqual(["pin"]);
  });
  it("offers only what fits someone's state", () => {
    expect(nextSteps(owner, person({ status: "invited" }))).toEqual(["link", "deactivate", "role", "outlets"]);
    expect(nextSteps(manager, person({ status: "on_leave" }))).toEqual(["return", "deactivate"]);
    expect(nextSteps(owner, person({ status: "disabled" }))).toEqual(["reactivate"]);
    expect(nextSteps(manager, person({ role: "manager" }))).toEqual([]);
  });
});
