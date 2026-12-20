import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cafeOverview, cafePart, changeState, editDetails, listCafes, newOwnerLink, saveSwitches } from "../../modules/platform/cafes";
import { addLead, leadOf } from "../../modules/platform/leads";
import { checkSlug, provisionCafe } from "../../modules/platform/provisioning";
import { acceptInvite, readInvite } from "../../modules/staff/invitations";
import { makeFixtures } from "./fixtures";

const { prisma, a, owner } = await makeFixtures();
afterAll(() => prisma.$disconnect());

const HOST = "super.localhost:3000", PASSWORD = "a long enough one";
const onTeam = async (platformRole) => {
  const email = `${platformRole}-${randomUUID()}@cravely.test`;
  const u = await prisma.user.create({ data: { email, password: "x", name: `${platformRole} person`, role: "superadmin", platformRole } });
  return { id: u.id, name: u.name, email, role: platformRole };
};
const form = (change) => {
  const slug = `t-${randomUUID().slice(0, 12)}`;
  return {
    key: randomUUID(), name: "Brew & Bloom", slug, address: "12 Park Street", planCode: "growth", trialDays: 14, tables: 4, brandHex: "#761631", darkHex: "#4a0e1f",
    menu: "starter", ownerName: "Asha Rao", ownerEmail: `${slug}@brew.in`, ...change,
  };
};
const make = (change, person = ops) => provisionCafe(person, form(change), HOST);
const tokenOf = (link) => new URL(link).searchParams.get("token");
const refused = (work) => work.then(() => null, (e) => e);
const leftBehind = async ({ slug, ownerEmail, key }) => [
  await prisma.tenant.count({ where: { slug } }), await prisma.user.count({ where: { email: ownerEmail } }), await prisma.mutationKey.count({ where: { key } }),
];

let ops;
beforeAll(async () => {
  ops = await onTeam("ops");
  for (const [code, active] of [["growth", true], ["retired", false]]) {
    await prisma.plan.upsert({ where: { code }, update: { active }, create: { code, name: code, price: 2999, active } });
  }
});

describe("setting up a café", () => {
  it("makes everything it needs, and doesn't open it yet", async () => {
    const sent = form(), made = await provisionCafe(ops, sent, HOST);
    const cafe = await prisma.tenant.findUnique({ where: { id: made.id }, include: { branches: true, items: true, users: true, subscription: true } });
    expect(cafe).toMatchObject({ status: "onboarding", slug: sent.slug, storeName: "Brew & Bloom", plan: "growth", onboardedAt: null, subscription: { status: "trialing", planCode: "growth" } });
    expect(cafe.branches).toHaveLength(1);
    expect(cafe.users).toMatchObject([{ role: "owner", staffStatus: "invited", password: "", email: sent.ownerEmail }]);
    expect(cafe.items.length).toBeGreaterThan(5);
    expect(cafe.items.every((i) => i.rating === 0 && i.reviews === 0 && i.pricePaise === i.price * 100)).toBe(true);
    expect(await prisma.table.count({ where: { tenantId: made.id, branchId: cafe.branches[0].id, legacyQrAllowed: false } })).toBe(4);

    // The link opens on the café's own address, and nothing that was kept gives it away.
    expect(made.link).toMatch(new RegExp(`^http://${sent.slug}\\.localhost:3000/api/admin/invitation/open\\?token=`));
    const kept = JSON.stringify([
      await prisma.mutationKey.findMany({ where: { key: sent.key } }), await prisma.auditLog.findMany({ where: { tenantId: made.id } }),
      await prisma.staffInvite.findMany({ where: { userId: cafe.users[0].id } }), cafe,
    ]);
    expect(kept).not.toContain(tokenOf(made.link));
    const log = await prisma.auditLog.findMany({ where: { tenantId: made.id, action: "tenant.create" } });
    expect(log).toHaveLength(1);
    expect(JSON.stringify(log[0].meta)).not.toContain("@");
  });

  it("takes the menu from a file, or leaves it empty", async () => {
    const csv = "Name,Category,Price\nFilter Coffee,Coffee,60\nNo price,Coffee,\nMasala Dosa,Breakfast,120";
    const [file, blank] = [await make({ menu: "csv", csv }), await make({ menu: "blank" })];
    expect(await prisma.item.findMany({ where: { tenantId: file.id }, orderBy: { name: "asc" }, select: { name: true, price: true, pricePaise: true } }))
      .toEqual([{ name: "Filter Coffee", price: 60, pricePaise: 6000 }, { name: "Masala Dosa", price: 120, pricePaise: 12_000 }]);
    expect(await prisma.item.count({ where: { tenantId: blank.id } })).toBe(0);
    const sent = form({ menu: "csv", csv: "Name,Price\nTea,free" });
    expect(await refused(provisionCafe(ops, sent, HOST))).toMatchObject({ status: 400, extra: { field: "menu" } });
    expect(await leftBehind(sent)).toEqual([0, 0, 0]);
  });

  it("leaves nothing behind when a later step fails", async () => {
    for (const planCode of ["retired", "no-such-plan"]) {
      const sent = form({ planCode });
      expect((await refused(provisionCafe(ops, sent, HOST))).status).toBe(400);
      expect(await leftBehind(sent)).toEqual([0, 0, 0]);
    }
    // The lead is the very last step.
    const { id } = await addLead(ops, { key: randomUUID(), cafe: "Lost", name: "Ravi", phone: "+91 98300 12345" });
    await prisma.lead.update({ where: { id }, data: { stage: "lost" } });
    const sent = form({ leadId: id });
    expect((await refused(provisionCafe(ops, sent, HOST))).status).toBe(409);
    expect(await leftBehind(sent)).toEqual([0, 0, 0]);
    expect(await leadOf(ops, id)).toMatchObject({ stage: "lost", tenantId: null, notes: [] });
  });

  it("gives the same café and a fresh link when the form is sent again", async () => {
    const sent = form(), first = await provisionCafe(ops, sent, HOST);
    const [again, twin] = await Promise.all([provisionCafe(ops, sent, HOST), provisionCafe(ops, sent, HOST)]);
    expect([again.id, twin.id]).toEqual([first.id, first.id]);
    expect(await prisma.tenant.count({ where: { slug: sent.slug } })).toBe(1);
    expect(await prisma.user.count({ where: { tenantId: first.id } })).toBe(1);
    expect(await readInvite(tokenOf(first.link), first.id)).toBeNull();
    expect((await refused(provisionCafe(ops, { ...sent, name: "Another name" }, HOST))).status).toBe(409);
  });

  it("gives one address to one café, also in the same moment", async () => {
    const slug = `t-${randomUUID().slice(0, 12)}`;
    const both = await Promise.allSettled([make({ slug }), make({ slug })]);
    expect(both.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(both.find((r) => r.status === "rejected").reason).toMatchObject({ status: 409, extra: { field: "slug" } });
    expect((await checkSlug(slug.toUpperCase())).problem).toBeTruthy();
    expect((await checkSlug(`${slug}-2`)).problem).toBeNull();
    expect(await refused(make({ slug: "admin" }))).toMatchObject({ status: 400, extra: { field: "slug" } });
  });

  it("lets the owner in only at that café", async () => {
    const sent = form(), made = await provisionCafe(ops, sent, HOST), token = tokenOf(made.link);
    for (const elsewhere of [a.id, null]) expect((await refused(acceptInvite({ token, password: PASSWORD, tenantId: elsewhere }))).status).toBe(400);
    expect(await acceptInvite({ token, password: PASSWORD, tenantId: made.id })).toEqual({ email: sent.ownerEmail });
    expect((await provisionCafe(ops, sent, HOST)).link).toBeNull(); // they chose a password, so nobody gets another way in
  });

  it("wins the lead it came from, once", async () => {
    const { id } = await addLead(ops, { key: randomUUID(), cafe: "Brew", name: "Asha", phone: "+91 98300 12345" });
    const both = await Promise.allSettled([make({ leadId: id }), make({ leadId: id })]);
    expect(both.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    const { value: made } = both.find((r) => r.status === "fulfilled");
    expect(await leadOf(ops, id)).toMatchObject({ stage: "won", tenantId: made.id });
    expect(await refused(make({ leadId: id }))).toMatchObject({ status: 409, extra: { cafeId: made.id } });
  });
});

describe("looking after a café", () => {
  it("opens when it is ready, and comes back from a suspension as it was", async () => {
    const made = await make(), move = (body) => changeState(ops, made.id, body);
    expect(await refused(move({ move: "open" }))).toMatchObject({ status: 409, extra: { missing: ["The owner has to sign in once."] } });
    expect((await refused(move({ move: "suspend", reason: " " }))).status).toBe(400);
    await move({ move: "suspend", reason: "Still testing" });
    expect(await cafeOverview(ops, made.id, HOST)).toMatchObject({ state: "suspended", stopped: { reason: "Still testing" } });
    expect(await move({ move: "resume" })).toEqual({ state: "onboarding" });

    await acceptInvite({ token: tokenOf(made.link), password: PASSWORD, tenantId: made.id });
    expect(await move({ move: "open" })).toEqual({ state: "active" });
    expect((await cafeOverview(ops, made.id, HOST)).openedAt).toBeInstanceOf(Date);
    const both = await Promise.allSettled([move({ move: "suspend", reason: "Not paid" }), move({ move: "suspend", reason: "Not paid" })]);
    expect(both.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(await move({ move: "resume" })).toEqual({ state: "active" });
    expect((await cafePart(ops, made.id, "activity")).rows.slice(0, 3).map((r) => r.says)).toEqual(["brought the café back", "suspended the café: Not paid", "opened the café for guests"]);
  });

  it("refuses to save over somebody else's change", async () => {
    const cafe = await cafeOverview(ops, a.id, HOST);
    const details = { name: "Alpha", storeName: "", address: "", phone: "", email: "", brandHex: "#112233", darkHex: "#001122", rev: cafe.rev };
    const both = await Promise.allSettled([editDetails(ops, a.id, details), saveSwitches(ops, a.id, { switches: { posEnabled: true }, rev: cafe.rev })]);
    expect(both.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect((await refused(editDetails(ops, a.id, { ...details, name: "Beta", rev: cafe.rev }))).status).toBe(409);
    expect(await prisma.auditLog.count({ where: { tenantId: a.id, action: { in: ["tenant.update", "tenant.switches"] } } })).toBe(1);
    expect(await refused(editDetails(ops, a.id, { ...details, brandHex: "red", rev: cafe.rev + 1 }))).toMatchObject({ status: 400, extra: { field: "brandHex" } });
  });

  it("sends a new link to the right address until the owner has joined", async () => {
    const made = await make(), { rows: [person] } = await cafePart(await onTeam("owner"), made.id, "team");
    const email = `right-${randomUUID()}@brew.in`;
    const fresh = await newOwnerLink(ops, made.id, { userId: person.id, name: "Asha R", email }, HOST);
    expect(await readInvite(tokenOf(made.link), made.id)).toBeNull();
    expect((await readInvite(tokenOf(fresh.link), made.id)).person.email).toBe(email);
    expect((await refused(newOwnerLink(ops, made.id, { userId: owner.id }, HOST))).status).toBe(404); // the owner of another café
    expect((await refused(newOwnerLink(ops, a.id, { userId: owner.id, email }, HOST))).status).toBe(409);
  });

  it("shows each role only what it may see", async () => {
    const [finance, support] = await Promise.all([onTeam("finance"), onTeam("support")]);
    const made = await make({ name: `Seen ${randomUUID().slice(0, 8)}` });
    const day = new Date(Date.now() - 86_400_000);
    await prisma.platformInvoice.create({ data: { no: `T-${randomUUID()}`, tenantId: made.id, planCode: "growth", periodStart: day, periodEnd: day, amount: 1000, tax: 180, total: 1180, paid: 180, dueAt: day } });
    await prisma.ticket.create({ data: { tenantId: made.id, subject: "Printer", openedBy: "Asha", dueAt: day } });

    const row = async (person, filter) => (await listCafes(person, { q: made.name, ...filter })).rows[0];
    expect(await row(finance)).toMatchObject({ unpaidPaise: 100_000, outlets: 1, state: "onboarding" });
    expect(await row(finance)).not.toHaveProperty("tickets");
    expect(await row(ops)).toMatchObject({ tickets: 1 });
    expect(await row(ops)).not.toHaveProperty("unpaidPaise");
    expect(await row(ops, { state: "active" })).toBeUndefined();

    expect(await cafeOverview(support, made.id, HOST)).toMatchObject({ unpaid: { overduePaise: 100_000 }, tickets: { open: 1, late: 1 } });
    expect(await cafePart(ops, made.id, "plan")).not.toHaveProperty("invoices");
    expect((await cafePart(finance, made.id, "plan")).invoices).toMatchObject([{ state: "overdue", open: 1000 }]);
    expect((await refused(cafePart(finance, made.id, "support"))).status).toBe(403);
    expect((await refused(cafePart(finance, "nobody", "plan"))).status).toBe(404);
  });
});
