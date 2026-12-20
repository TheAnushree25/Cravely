import { describe, expect, it, vi } from "vitest";
import { cleanQuery, searchCafe } from "./cafe";

const gate = (role, branchIds = null) => ({ tenantId: "t1", staff: { id: "me", role }, branchIds });
// A database that finds nothing and remembers what it was asked.
const database = (answers = {}) => Object.fromEntries(["order", "item", "table", "user"].map((name) => [name, { findMany: vi.fn(async (ask) => answers[name]?.(ask) ?? []) }]));
const group = (result, id) => result.groups.find((g) => g.id === id);

describe("what can be searched for", () => {
  it("takes 2 to 120 characters and tidies the rest", () => {
    expect(cleanQuery("  iced \u0000\n  latte ")).toBe("iced latte");
    for (const bad of [null, undefined, "", " a ", "x".repeat(121)]) expect(() => cleanQuery(bad)).toThrow();
  });
});

describe("who gets which answers", () => {
  it("never asks for customers or the team on behalf of a cashier", async () => {
    const db = database();
    const result = await searchCafe(gate("cashier", ["b1"]), "asha", { db });
    expect(db.user.findMany).not.toHaveBeenCalled();
    expect(db.table.findMany).not.toHaveBeenCalled();
    expect(result.groups.map((g) => g.id)).toEqual(["orders", "menu", "pages"]);
  });
  it("limits every place to the person's outlets before asking", async () => {
    const db = database();
    await searchCafe(gate("manager", ["b1"]), "asha", { db });
    const here = { branchId: { in: ["b1"] } };
    expect(db.order.findMany.mock.calls[0][0].where.AND[0]).toEqual({ tenantId: "t1", ...here });
    expect(db.table.findMany.mock.calls[0][0].where.AND[0]).toEqual({ tenantId: "t1", ...here });
    const people = db.user.findMany.mock.calls.map(([ask]) => ask.where.AND[0]);
    expect(people).toContainEqual({ tenantId: "t1", role: "customer", orders: { some: here } });
    expect(people.every((p) => p.orders || p.OR)).toBe(true);
  });
  it("offers only pages the person may open", async () => {
    const pages = async (role, q, pos) => group(await searchCafe(gate(role), q, { db: database(), pos }), "pages").items.map((i) => i.href);
    expect(await pages("owner", "till", true)).toEqual(["/admin/pos", "/admin/pos/settings"]);
    expect(await pages("owner", "till", false)).toEqual([]);
    expect(await pages("cashier", "outlets")).toEqual([]);
  });
});

describe("the answers", () => {
  const item = (n) => ({ id: `i${n}`, name: `Latte ${n}`, price: 180, pricePaise: null, live: true });
  it("shows a failed place as failed and still brings the others", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const result = await searchCafe(gate("owner"), "latte", { db: database({ order: () => { throw new Error("down"); }, item: () => [item(1)] }) });
    expect(group(result, "orders")).toEqual({ id: "orders", label: "Orders", items: [], failed: true });
    expect(group(result, "menu").items[0]).toEqual({ id: "i1", title: "Latte 1", note: "₹180", href: "/admin/menu?q=Latte%201" });
    expect(group(result, "tables")).toEqual({ id: "tables", label: "Tables", items: [] }); // nothing found isn't a failure
  });
  it("stops at six, best matches first", async () => {
    const asked = [];
    const answer = ({ where, take }) => {
      const step = Object.keys(where.AND[1].OR[0].name)[0];
      asked.push([step, take, where.AND[2].id.notIn.length]);
      return { equals: [item(1)], startsWith: [2, 3, 4, 5, 6].map(item), contains: [item(7)] }[step];
    };
    const result = await searchCafe(gate("cashier"), "latte", { db: database({ item: answer }) });
    expect(group(result, "menu").items.map((i) => i.id)).toEqual(["i1", "i2", "i3", "i4", "i5", "i6"]);
    expect(asked).toEqual([["equals", 6, 0], ["startsWith", 5, 1]]);
    expect(group(result, "menu").items[0].href).toBe("/admin/menu/availability?q=Latte%201"); // a cashier can't edit the menu
  });
  it("shows a guest's number, never the made-up address behind it", async () => {
    const guest = { id: "u1", name: null, phone: "+919876543210", email: "p919876543210@phone.shoku" };
    const found = ({ where }) => (where.AND[0].role === "customer" && !where.AND[2].id.notIn.length ? [guest] : []);
    const result = await searchCafe(gate("owner"), "98765 43210", { db: database({ user: found }) });
    expect(group(result, "customers").items).toEqual([{ id: "u1", title: "+919876543210", note: "", href: "/admin/customers?open=u1" }]); // no number in the address
  });
});
