import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => { process.env.KEY_ENCRYPTION_KEY = "only-for-tests"; });
vi.mock("next-auth", () => ({ default: () => {}, getServerSession: vi.fn() }));
vi.mock("@/lib/tenant", () => ({ getHostTenant: async () => null }));
import { getServerSession } from "next-auth";
import * as download from "../../app/api/pitch/download/route";
import * as pitch from "../../app/api/pitch/route";
import * as source from "../../app/api/pitch/source/route";
import * as ai from "../../app/api/super/ai/route";
import * as audit from "../../app/api/super/audit/route";
import * as searching from "../../app/api/super/search/route";
import * as settings from "../../app/api/super/settings/route";
import * as team from "../../app/api/super/team/route";
import * as users from "../../app/api/super/users/route";
import { audienceForRole } from "../../modules/access/sessions";
import { auditPage } from "../../modules/platform/audit";
import { saveSettings, settingsPage } from "../../modules/platform/settings";
import { changeTeamRole, disableMember, enableMember, inviteMember, newTeamLink, signOutMember, teamPage } from "../../modules/platform/team";
import { findPeople, onePerson } from "../../modules/platform/users";
import { acceptInvite, readInvite } from "../../modules/staff/invitations";
import { makeFixtures } from "./fixtures";

vi.setConfig({ testTimeout: 60_000 }); // a busy computer is slow, not wrong
const { prisma, a, b, a1, owner: cafeOwner } = await makeFixtures();
afterAll(() => prisma.$disconnect());

const PASSWORD = "a long enough one";
const email = (word = "person") => `${word}-${randomUUID()}@cravely.test`;
const onTeam = async (platformRole, data = {}) => {
  const u = await prisma.user.create({ data: { email: email(platformRole || "none"), password: "x", name: `${platformRole} person`, role: "superadmin", platformRole, ...data } });
  return { id: u.id, name: u.name, email: u.email, role: platformRole };
};
const account = (id) => prisma.user.findUnique({ where: { id } });
const refused = (work) => work.then(() => null, (e) => e.status);

// Signs somebody in the way the session cookie would, and calls a route.
const signIn = async (id) => {
  const u = id && (await account(id));
  getServerSession.mockResolvedValue(u ? { user: { id, epoch: u.sessionEpoch, signedInAt: Date.now(), audience: audienceForRole(u.role), tenantId: u.tenantId } } : null);
};
const call = async ({ GET, POST }, { path = "/", body, headers } = {}) => {
  const req = new Request(`http://super.localhost:3000${path}`, {
    headers: { host: "super.localhost:3000", ...headers }, ...(body === undefined ? {} : { method: "POST", body: body instanceof FormData ? body : JSON.stringify(body) }),
  });
  return (body === undefined ? GET : POST)(req, { params: Promise.resolve({}) });
};
beforeEach(() => signIn(null));

describe("each role opens its own areas and no others", () => {
  const READ = { team, settings, users, audit, pitch };
  it.each([
    ["owner", ["team", "settings", "users", "audit", "pitch"]], ["ops", ["users", "audit"]], ["support", ["users", "audit"]], ["finance", ["audit"]], ["readonly", ["users", "audit"]],
  ])("%s", async (role, allowed) => {
    await signIn((await onTeam(role)).id);
    for (const [area, route] of Object.entries(READ)) expect([area, (await call(route)).status]).toEqual([area, allowed.includes(area) ? 200 : 403]);
    expect((await call(searching, { path: "/?q=alpha" })).status).toBe(200);
    if (role === "owner") return;
    const writes = [[team, { name: "X", email: email(), role: "owner" }], [settings, { group: "invoice", rev: "", fields: {} }], [ai, {}], [pitch, new FormData()]];
    for (const [route, body] of writes) expect((await call(route, { body })).status).toBe(403);
  });

  it("refuses a platform account without a role, a café owner, and somebody who isn't signed in", async () => {
    for (const [id, status] of [[(await onTeam(null)).id, 403], [cafeOwner.id, 403], [null, 401]]) {
      await signIn(id);
      for (const route of [team, settings, users, audit, pitch, searching]) expect((await call(route, { path: "/?q=alpha" })).status).toBe(status);
    }
  });
});

describe("the platform team", () => {
  it("invites somebody once, with a link that works once", async () => {
    const owner = await onTeam("owner"), address = email("New.Person");
    await signIn(owner.id);
    const made = await (await call(team, { body: { name: " Asha Rao ", email: address, role: "support", staffStatus: "active", tenantId: a.id } })).json();
    expect(made).toEqual({ id: made.id, name: "Asha Rao", link: expect.stringMatching(/^http:\/\/super\.localhost:3000\/api\/super\/invitation\/open\?token=.{20,}$/) });
    expect(await account(made.id)).toMatchObject({ email: address.toLowerCase(), role: "superadmin", platformRole: "support", staffStatus: "invited", tenantId: null });
    expect((await call(team, { body: { name: "Again", email: address.toUpperCase(), role: "support" } })).status).toBe(409);

    const token = new URL(made.link).searchParams.get("token");
    expect(await readInvite(token, a.id)).toBeNull(); // not at a café
    await acceptInvite({ token, password: PASSWORD, tenantId: null });
    expect((await account(made.id)).staffStatus).toBe("active");
    expect(await refused(acceptInvite({ token, password: PASSWORD, tenantId: null }))).toBe(400);
  });

  it("ends a link that ran out, and an older one when a new one is made", async () => {
    const owner = await onTeam("owner");
    const { id, token } = await inviteMember(owner, { name: "Late", email: email(), role: "ops" });
    const { token: newer } = await newTeamLink(owner, id);
    expect(await readInvite(token, null)).toBeNull();
    expect(await readInvite(newer, null)).not.toBeNull();
    await prisma.staffInvite.updateMany({ where: { userId: id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    expect(await readInvite(newer, null)).toBeNull();
    expect(await refused(acceptInvite({ token: newer, password: PASSWORD, tenantId: null }))).toBe(400);
    expect((await teamPage(owner)).rows.find((r) => r.id === id)).toMatchObject({ status: "invited", hasLink: false });
  });

  it.each([
    ["disable", disableMember], ["demote", (me, id) => changeTeamRole(me, id, "support")],
  ])("always keeps an owner, even when two of them %s each other at once", async (_, work) => {
    const [one, two] = [await onTeam("owner"), await onTeam("owner")];
    const both = await Promise.allSettled([work(one, two.id), work(two, one.id)]);
    expect(both.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(both.find((r) => r.status === "rejected").reason.status).toBe(403);
    expect(await prisma.user.count({ where: { id: { in: [one.id, two.id] }, platformRole: "owner", staffStatus: "active" } })).toBe(1);
  });

  it("lets nobody change or disable themselves, but everybody sign out everywhere", async () => {
    const owner = await onTeam("owner");
    expect([await refused(changeTeamRole(owner, owner.id, "support")), await refused(disableMember(owner, owner.id)), await refused(newTeamLink(owner, owner.id))]).toEqual([403, 403, 403]);
    await signIn(owner.id);
    expect((await call(team)).status).toBe(200);
    await signOutMember(owner, owner.id);
    expect((await call(team)).status).toBe(401);
  });

  it("locks a disabled person out at once, and doesn't take the old password back", async () => {
    const [owner, person] = [await onTeam("owner"), await onTeam("ops")];
    const { token } = await newTeamLink(owner, person.id);
    await signIn(person.id);
    expect((await call(users)).status).toBe(200);
    await disableMember(owner, person.id);
    expect((await call(users)).status).toBe(401);
    expect(await readInvite(token, null)).toBeNull();
    expect(await refused(newTeamLink(owner, person.id))).toBe(409);

    const { token: back } = await enableMember(owner, person.id);
    expect(await account(person.id)).toMatchObject({ staffStatus: "invited", password: "", platformRole: "ops" });
    await acceptInvite({ token: back, password: PASSWORD, tenantId: null });
    expect((await account(person.id)).staffStatus).toBe("active");
  });

  it("asks for a new sign-in after a role changed, and then allows what the new role may do", async () => {
    const [owner, person] = [await onTeam("owner"), await onTeam("support")];
    await signIn(person.id);
    await changeTeamRole(owner, person.id, "finance");
    expect((await call(users)).status).toBe(401);
    await signIn(person.id);
    expect([(await call(users)).status, (await call(audit)).status]).toEqual([403, 200]);
  });

  it("gives a role to an account that never had one, and never touches somebody at a café", async () => {
    const [owner, none] = [await onTeam("owner"), await onTeam(null)];
    expect(await changeTeamRole(owner, none.id, "readonly")).toEqual({ role: "readonly" });
    for (const work of [(id) => changeTeamRole(owner, id, "owner"), (id) => disableMember(owner, id), (id) => newTeamLink(owner, id)]) {
      expect(await refused(work(cafeOwner.id))).toBe(404);
    }
    expect((await account(cafeOwner.id)).platformRole).toBeNull();
  });
});

describe("platform settings", () => {
  const revOf = async (group) => (await settingsPage()).groups[group].rev;
  const look = async () => [{ address: "104.18.6.192" }];

  it("saves one group, ignores what it doesn't know, and refuses an old copy", async () => {
    const owner = await onTeam("owner"), rev = await revOf("invoice");
    const issuer = `Cravely ${randomUUID().slice(0, 6)}`;
    expect(await saveSettings(owner, { group: "invoice", rev, fields: { issuer, taxPct: "18", admin: "yes", "ai.key": "x" } })).toEqual({ changed: ["issuer"] });
    expect(await refused(saveSettings(owner, { group: "invoice", rev, fields: { issuer: "Too late" } }))).toBe(409);
    expect(await prisma.platformSetting.count({ where: { key: { in: ["invoice.admin", "invoice.ai.key"] } } })).toBe(0);
    for (const fields of [{ taxPct: 99 }, { taxPct: null }, { dueDays: 1.5 }, { gstin: "123" }, { prefix: "A-1" }, { issuer: " " }]) {
      expect([fields, await refused(saveSettings(owner, { group: "invoice", rev: await revOf("invoice"), fields }))]).toEqual([fields, 400]);
    }
    expect(await refused(saveSettings(owner, { group: "__proto__", rev: "", fields: {} }))).toBe(400);
    expect(await refused(saveSettings(owner, { group: "newCafe", rev: await revOf("newCafe"), fields: { planCode: "no-such-plan" } }))).toBe(400);
  });

  it("keeps the AI key to itself: encrypted, never sent back, never in the log", async () => {
    const owner = await onTeam("owner"), key = `sk-${randomUUID()}`;
    const put = async (fields) => saveSettings(owner, { group: "ai", rev: await revOf("ai"), fields }, { look });
    await put({ baseUrl: "https://api.openai.com/v1", model: "gpt-5", key });
    const row = await prisma.platformSetting.findUnique({ where: { key: "ai.key" } });
    expect(row.value.startsWith("enc:v1:")).toBe(true);
    const page = await settingsPage();
    expect(page.key).toMatchObject({ set: true, readable: true, last4: key.slice(-4) });
    expect(JSON.stringify(page)).not.toContain(key);

    expect(await put({ model: "gpt-5", key: "" })).toEqual({ changed: [] }); // empty keeps it
    expect(await refused(put({ baseUrl: "https://elsewhere.example.com/v1" }))).toBe(400); // not without its own key
    expect((await prisma.platformSetting.findUnique({ where: { key: "ai.key" } })).value).toBe(row.value);

    const logged = await prisma.auditLog.findMany({ where: { actorId: owner.id, action: "platform.settings" } });
    expect(logged).toHaveLength(1);
    expect(JSON.parse(logged[0].meta).changed).toContain("key");
    expect(JSON.stringify(logged)).not.toContain(key);
    expect(await put({ removeKey: true })).toEqual({ changed: ["key"] });
    expect((await settingsPage()).key.set).toBe(false);
  });
});

describe("people at the cafés", () => {
  const PHONE = `+9198${String(Date.now()).slice(-8)}`;
  const guest = (cafe, data) =>
    prisma.user.create({ data: { tenantId: cafe.id, email: `guest-${randomUUID()}@mail.in`, password: "x", role: "customer", name: "Priya Sen", phone: PHONE, ...data } });

  it("shows one person per café, also when the phone number is the same", async () => {
    const [here, there] = [await guest(a), await guest(b)];
    const { rows } = await findPeople({ role: "owner" }, { q: PHONE });
    expect(rows.map((r) => r.id).sort()).toEqual([here.id, there.id].sort());
    expect(rows.map((r) => r.cafe.name).sort()).toEqual(["Alpha Cafe", "Beta Cafe"]);
    expect((await findPeople({ role: "owner" }, { q: PHONE, cafe: a.id })).rows.map((r) => r.id)).toEqual([here.id]);
  });

  it("hides contacts from support, who can still find somebody by a complete number", async () => {
    const digits = `97${String(Date.now()).slice(-8)}`, viewer = await onTeam("support"), known = await guest(a, { phone: `+91${digits}`, name: "Kabir" });
    expect((await findPeople(viewer, { q: digits.slice(0, 8) })).rows).toEqual([]);
    const [row] = (await findPeople(viewer, { q: `${digits.slice(0, 5)} ${digits.slice(5)}` })).rows;
    expect(row).toMatchObject({ id: known.id, phone: `•••••• ${digits.slice(-4)}`, email: "g•••@mail.in" });
    const seen = JSON.stringify(await onePerson(viewer, known.id));
    expect([seen.includes(digits), seen.includes("guest-")]).toEqual([false, false]);
    expect((await onePerson(await onTeam("owner"), known.id)).phone).toBe(`+91${digits}`);
  });

  it("shows this café's own orders and points, and notes who looked", async () => {
    const viewer = await onTeam("owner"), person = await guest(a, { points: 40, phone: null });
    await prisma.order.create({
      data: { tenantId: a.id, branchId: a1.id, userId: person.id, subtotal: 238, tax: 12, reward: 0, total: 250, totalPaise: 25050, status: "completed", orderNo: `A-${randomUUID().slice(0, 8)}` },
    });
    await prisma.pointsEntry.createMany({ data: [{ tenantId: a.id, userId: person.id, delta: 40, reason: "sale" }, { tenantId: b.id, userId: person.id, delta: 999, reason: "sale" }] });
    const seen = await onePerson(viewer, person.id);
    expect(seen).toMatchObject({ guest: true, points: 40, orders: [{ paise: 25050, status: "completed" }], history: [{ delta: 40, reason: "sale" }] });
    const [entry] = (await auditPage({ person: viewer.id })).rows;
    expect(entry).toMatchObject({ action: "users.open", says: "looked up Priya Sen at Alpha Cafe" });
    expect([await refused(onePerson(viewer, "nobody")), await refused(onePerson(viewer, viewer.id))]).toEqual([404, 404]);
  });

  it("pages through everybody once", async () => {
    await prisma.user.createMany({
      data: Array.from({ length: 35 }, (_, i) => ({ tenantId: b.id, email: `many-${i}-${randomUUID()}@mail.in`, password: "x", role: "customer", name: `Many ${i}` })),
    });
    const seen = [];
    for (let after = null; ;) {
      const { rows, next } = await findPeople({ role: "owner" }, { q: "many ", cafe: b.id, after });
      seen.push(...rows.map((r) => r.id));
      if (!next) break;
      after = next;
    }
    expect([seen.length, new Set(seen).size]).toEqual([35, 35]);
  });
});

describe("the pitch deck", () => {
  const form = (kind, bytes) => { const f = new FormData(); f.set("kind", kind); f.set("file", new File([bytes], "deck.pdf")); return f; };

  it("takes a real PDF from an owner, gives it to everybody, and tells nobody else who uploaded it", async () => {
    const owner = await onTeam("owner");
    await signIn(owner.id);
    for (const body of [form("pdf", "<html>not a pdf</html>"), form("pptx", "%PDF-1.7"), form("exe", "%PDF-1.7"), new FormData()]) expect((await call(pitch, { body })).status).toBe(400);
    expect((await call(pitch, { body: form("pdf", "%PDF-1.7"), headers: { "content-length": String(40 * 1024 * 1024) } })).status).toBe(413);
    const versions = await Promise.all([1, 2].map(async (n) => (await (await call(pitch, { body: form("pdf", `%PDF-1.7 number ${n}`) })).json()).version));
    expect(Math.abs(versions[0] - versions[1])).toBe(1); // two at once don't share a number
    expect((await (await call(pitch)).json()).pdf).toMatchObject({ version: Math.max(...versions), uploadedBy: owner.name });

    await signIn(null);
    const file = await call(download);
    expect([file.status, file.headers.get("content-type"), (await file.text()).slice(0, 8)]).toEqual([200, "application/pdf", "%PDF-1.7"]);
    expect([(await call(pitch)).status, (await call(source)).status]).toEqual([401, 401]);
  });
});
