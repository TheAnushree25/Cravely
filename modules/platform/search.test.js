import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ asked: [], rows: {} }));
vi.mock("@/lib/db", () => ({
  // Every table answers with the rows of this test and remembers that it was asked.
  prisma: new Proxy({}, {
    get: (_, table) => ({
      findMany: async (args) => {
        db.asked.push([table, args]);
        const rows = db.rows[table];
        if (rows instanceof Error) throw rows;
        return rows || [];
      },
    }),
  }),
}));
vi.mock("@/lib/audit", () => ({ recordAudit: async () => {} }));
const { search } = await import("./search");
const { contact, contactMatch, like } = await import("./users");

const as = (role) => ({ id: "me", role });
const guest = { id: "u1", name: "Priya", email: "priya@mail.in", phone: "+919830012345", role: "customer", tenant: { id: "c1", name: "Blue Tokai" } };
const tables = () => [...new Set(db.asked.map(([table]) => table))].sort();
beforeEach(() => { db.asked = []; db.rows = {}; });

describe("who may search what", () => {
  it.each([
    ["owner", ["lead", "platformInvoice", "tenant", "ticket", "user"]],
    ["ops", ["lead", "tenant", "ticket", "user"]],
    ["support", ["platformInvoice", "tenant", "ticket", "user"]],
    ["finance", ["platformInvoice", "tenant"]],
    ["readonly", ["lead", "platformInvoice", "tenant", "ticket", "user"]],
    ["somebody", []],
  ])("%s only causes questions to their own areas", async (role, expected) => {
    await search(as(role), "blue");
    expect(tables()).toEqual(expected);
  });

  it("finds only the pages in this person's menu", async () => {
    const pages = async (role) => (await search(as(role), "set")).groups.find((g) => g.id === "pages").items;
    expect(await pages("owner")).toEqual([{ id: "/super/settings", title: "Settings", href: "/super/settings" }]);
    expect(await pages("support")).toEqual([]);
  });
});

describe("what comes back", () => {
  it("is refused when it is too short or too long", async () => {
    for (const q of ["", " a ", null, "x".repeat(121)]) await expect(search(as("owner"), q)).rejects.toMatchObject({ status: 400 });
    expect(db.asked).toEqual([]);
  });

  it("survives one part that breaks", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    db.rows = { ticket: new Error("no connection"), tenant: [{ id: "c1", name: "Blue Tokai", slug: "blue-tokai", status: "active" }] };
    const { groups } = await search(as("owner"), "blue");
    expect(groups.find((g) => g.id === "tickets")).toEqual({ id: "tickets", label: "Support", items: [], failed: true });
    expect(groups.find((g) => g.id === "cafes").items).toEqual([{ id: "c1", title: "Blue Tokai", note: "blue-tokai · Active", href: "/super/cafes/c1" }]);
    expect(JSON.stringify(groups)).not.toContain("no connection");
  });

  it("never holds more than six of a kind", async () => {
    db.rows = { user: Array.from({ length: 7 }, (_, i) => ({ ...guest, id: `u${i}` })) };
    expect((await search(as("owner"), "priya")).groups.find((g) => g.id === "people").items).toHaveLength(6);
    for (const [table, { take }] of db.asked) expect(take).toBeLessThanOrEqual(table === "user" ? 7 : 6);
  });

  it("shows contacts whole only to roles with full access to the area", async () => {
    db.rows = { user: [guest], lead: [{ id: "l1", cafe: "Brew", name: "Ravi", city: "Pune", email: "ravi@brew.in", phone: "9830054321" }] };
    const note = async (role, group) => (await search(as(role), "pri")).groups.find((g) => g.id === group)?.items[0].note;
    expect(await note("owner", "people")).toBe("Guest at Blue Tokai · priya@mail.in");
    expect(await note("support", "people")).toBe("Guest at Blue Tokai · p•••@mail.in");
    expect(await note("ops", "leads")).toBe("Ravi · Pune · 9830054321");
    expect(await note("readonly", "leads")).toBe("Ravi · Pune · •••••• 4321");
  });
});

describe("contacts", () => {
  it("can't be guessed bit by bit by somebody who only sees a part", () => {
    expect(contactMatch("98300", false)).toEqual([{ email: { equals: "98300", mode: "insensitive" } }]);
    expect(contactMatch("+91 98300 12345", false)).toContainEqual({ phone: { endsWith: "9830012345" } });
    expect(contactMatch("98300", true)).toContainEqual({ phone: { contains: "98300" } });
  });

  it("takes % and _ as they were typed", () => {
    expect(like("50%_off\\")).toEqual({ contains: "50\\%\\_off\\\\", mode: "insensitive" });
    expect(contactMatch("%@%", false)[0].email.equals).toBe("\\%@\\%");
  });

  it("hides the made-up address of a guest who only gave a phone number", () => {
    expect(contact({ email: "p919830012345@phone.cravely", phone: "+919830012345" }, true)).toEqual({ email: "", phone: "+919830012345" });
    expect(contact({ email: "a@b.in", phone: null }, false)).toEqual({ email: "a•••@b.in", phone: "" });
  });
});
