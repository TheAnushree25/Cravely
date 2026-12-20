import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => { process.env.KEY_ENCRYPTION_KEY = "only-for-this-test"; });

import { makeFixtures } from "./fixtures";
import { composePage, sentCampaigns, startCampaign } from "../../modules/marketing/campaigns";
import { sendNudges } from "../../modules/marketing/nudges";
import { addOffer, changeOffer, checkOffer } from "../../modules/marketing/offers";
import { sendQueued } from "../../modules/marketing/send";
import { saveWhatsapp, sendTest, whatsappSettings } from "../../modules/marketing/whatsapp";

const { prisma } = await makeFixtures();
// Nothing leaves this computer: the provider is played by this function.
const reached = [];
vi.stubGlobal("fetch", vi.fn(async (url, { body }) => {
  const { to } = JSON.parse(body);
  reached.push(to);
  await new Promise((r) => setTimeout(r, 5));
  return to.endsWith("0000") ? new Response("no such number", { status: 400 }) : Response.json({ messages: [{ id: "1" }] });
}));
afterAll(() => { vi.unstubAllGlobals(); return prisma.$disconnect(); });
// Every test gets its own café, and messages left over from another one don't get in the way.
beforeEach(async () => { reached.length = 0; await prisma.message.deleteMany({ where: { status: { in: ["queued", "sending"] } } }); });

const CONNECTED = { waProvider: "meta", waEnabled: true, waConfig: JSON.stringify({ phoneId: "12345", token: "plain-old-token" }) };
let n = 10_000;
async function cafe({ live = true, guests = 0 } = {}) {
  const tenant = await prisma.tenant.create({ data: { name: "Gamma", slug: `g-${randomUUID()}`, status: "active", contactPhone: "9800011122", ...(live && CONNECTED) } });
  const owner = await prisma.user.create({ data: { tenantId: tenant.id, name: "Owner", email: `${randomUUID()}@test.app`, password: "x", role: "owner" } });
  const gate = { tenantId: tenant.id, staff: { id: owner.id, name: "Owner", role: "owner" }, branchIds: null };
  const add = (over) => prisma.user.create({ data: { tenantId: tenant.id, name: "Asha Rao", email: `${randomUUID()}@test.app`, phone: `+9198765${++n}`, password: "x", role: "customer", points: 20, waOptIn: true, ...over } });
  const people = [];
  for (let i = 0; i < guests; i++) people.push(await add());
  return { tenant, gate, add, people };
}
const ask = (people, over) => ({ segment: "all", template: "Hi {name}, {points} points at {brand}", people, key: randomUUID(), ...over });
const messages = (tenantId, where) => prisma.message.findMany({ where: { tenantId, ...where } });
const tail = (numbers) => numbers.map((p) => p.slice(-10)).sort();

describe("starting a campaign", () => {
  it("starts once for the same request, even when it arrives twice at the same moment", async () => {
    const { gate, tenant } = await cafe({ guests: 3 }), body = ask(3);
    const [one, two] = await Promise.all([startCampaign(gate, body), startCampaign(gate, body)]);
    expect(one.id).toBe(two.id);
    expect(await messages(tenant.id)).toHaveLength(3);
    expect((await messages(tenant.id))[0]).toMatchObject({ status: "queued", body: "Hi Asha, 20 points at Gamma" });
    await expect(startCampaign(gate, { ...body, template: "Something else" })).rejects.toMatchObject({ status: 409 });
    expect(reached).toEqual([]); // nothing goes out inside the request
  });
  it("only writes to guests who said yes and have a number", async () => {
    const { gate, tenant, add, people } = await cafe({ guests: 1 });
    await add({ waOptIn: false });
    await add({ phone: null });
    const page = await composePage(gate);
    expect(page).toMatchObject({ demo: false, left: 2 });
    expect(page.groups.find((g) => g.id === "all").people).toBe(1);
    expect(JSON.stringify(page)).not.toContain(people[0].phone);
    await startCampaign(gate, ask(1));
    expect((await messages(tenant.id)).map((m) => m.userId)).toEqual([people[0].id]);
  });
  it("asks again when the number of people isn't the one that was confirmed", async () => {
    const { gate, tenant } = await cafe({ guests: 2 });
    await expect(startCampaign(gate, ask(1))).rejects.toMatchObject({ status: 409 });
    await expect(startCampaign(gate, ask(2, { segment: "nobody" }))).rejects.toMatchObject({ status: 400 });
    expect(await messages(tenant.id)).toEqual([]);
  });
});

describe("sending", () => {
  it("never sends one message twice when two senders run together", async () => {
    const { gate, tenant, add, people } = await cafe({ guests: 24 });
    const refused = await add({ phone: "+919876500000" }); // the provider refuses this one
    await startCampaign(gate, ask(25));
    for (let i = 0; i < 4; i++) await Promise.all([sendQueued({ db: prisma }), sendQueued({ db: prisma })]);
    expect(tail(reached)).toEqual(tail([...people, refused].map((p) => p.phone)));
    expect(await prisma.campaign.findFirst({ where: { tenantId: tenant.id } })).toMatchObject({ status: "sent", sentCount: 24 });
    expect((await sentCampaigns(gate, {})).rows).toMatchObject([{ people: 25, sent: 24, missed: 1, waiting: 0, sending: false }]);
  });
  it("skips somebody who said no after it was written", async () => {
    const { gate, tenant, people } = await cafe({ guests: 2 });
    await startCampaign(gate, ask(2));
    await prisma.user.update({ where: { id: people[0].id }, data: { waOptIn: false } });
    await sendQueued({ db: prisma });
    expect(tail(reached)).toEqual(tail([people[1].phone]));
    expect((await messages(tenant.id, { userId: people[0].id }))[0].status).toBe("skipped");
  });
  it("marks one that got stuck as failed instead of sending it again", async () => {
    const { gate, tenant } = await cafe({ guests: 1 }), now = Date.now();
    await startCampaign(gate, ask(1));
    const stuck = (minutes) => prisma.message.updateMany({ where: { tenantId: tenant.id }, data: { status: "sending", error: new Date(now - minutes * 60_000).toISOString() } });
    await stuck(9);
    await sendQueued({ db: prisma, now: new Date(now) });
    expect((await messages(tenant.id))[0].status).toBe("sending");
    await stuck(11);
    await sendQueued({ db: prisma, now: new Date(now) });
    expect((await messages(tenant.id))[0].status).toBe("failed");
    expect(reached).toEqual([]);
    expect((await prisma.campaign.findFirst({ where: { tenantId: tenant.id } })).status).toBe("sent");
  });
  it("keeps a demo a demo, even when WhatsApp is connected a moment later", async () => {
    const { gate, tenant } = await cafe({ live: false, guests: 2 });
    await startCampaign(gate, ask(2));
    await prisma.tenant.update({ where: { id: tenant.id }, data: CONNECTED });
    await sendQueued({ db: prisma });
    expect(reached).toEqual([]);
    expect((await sentCampaigns(gate, {})).rows).toMatchObject([{ sent: 0, demo: 2 }]);
  });
});

describe("reminders", () => {
  it("go to each guest once a week at most, also when two runs overlap", async () => {
    const { tenant, add } = await cafe();
    await prisma.reward.create({ data: { tenantId: tenant.id, title: "Free coffee", cost: 100 } });
    const near = await add({ points: 60 });
    await add({ points: 10 });
    await add({ points: 70, waOptIn: false });
    const now = new Date(), mine = () => messages(tenant.id, { kind: "nudge" }), later = (days) => sendNudges({ db: prisma, now: new Date(now.getTime() + days * 86_400_000) });
    await Promise.all([later(0), later(0)]);
    expect(await mine()).toMatchObject([{ userId: near.id, status: "queued" }]);
    expect((await mine())[0].body).toContain("40 points");
    await later(6);
    expect(await mine()).toHaveLength(1);
    await later(8);
    expect(await mine()).toHaveLength(2);
    await prisma.tenant.update({ where: { id: tenant.id }, data: { waNudges: false } });
    await later(16);
    expect(await mine()).toHaveLength(2);
  });
});

describe("the connection", () => {
  const look = async (host) => [{ address: host === "inside.example.com" ? "10.0.0.5" : "93.184.216.34" }];
  it("keeps the key encrypted, shows only its end, and keeps it when the field is empty", async () => {
    const { gate, tenant } = await cafe({ live: false }), { rev } = await whatsappSettings(gate);
    const form = { provider: "meta", fields: { phoneId: "5551234567" }, key: "EAAG-very-secret-9876", live: true, orderUpdates: true, reminders: false };
    const saved = await saveWhatsapp(gate, { ...form, rev });
    expect(saved).toMatchObject({ demo: false, live: true, reminders: false, key: { set: true, last4: "9876" }, fields: { phoneId: "5551234567" } });
    expect(JSON.stringify(saved)).not.toContain("secret");
    const { waConfig } = await prisma.tenant.findUnique({ where: { id: tenant.id } });
    expect(waConfig).toContain("enc:v1:");
    expect(waConfig).not.toContain("secret");
    expect(await saveWhatsapp(gate, { ...form, key: "", rev: saved.rev })).toMatchObject({ key: { last4: "9876" }, demo: false });
    await expect(saveWhatsapp(gate, { ...form, rev })).rejects.toMatchObject({ status: 409 });
    expect(JSON.stringify(await prisma.activityLog.findMany({ where: { tenantId: tenant.id } }))).not.toContain("secret");
  });
  it("sends a test only to the owner's number, five times an hour", async () => {
    const { gate } = await cafe();
    for (let i = 0; i < 5; i++) await sendTest(gate);
    expect(new Set(tail(reached))).toEqual(new Set(["9800011122"]));
    await expect(sendTest(gate)).rejects.toMatchObject({ status: 429 });
    expect(reached).toHaveLength(5);
  });
  it("still reads what was saved before keys were encrypted, and encrypts it on the next save", async () => {
    const { gate, tenant } = await cafe(), old = await whatsappSettings(gate);
    expect(old).toMatchObject({ demo: false, key: { set: true, last4: "oken" } });
    await saveWhatsapp(gate, { provider: "meta", fields: old.fields, key: "", live: true, orderUpdates: true, reminders: true, rev: old.rev });
    expect((await prisma.tenant.findUnique({ where: { id: tenant.id } })).waConfig).not.toContain("plain-old-token");
    expect((await whatsappSettings(gate)).demo).toBe(false);
  });
  it("only takes a public https address, and never sends a saved key to a new one", async () => {
    const { gate } = await cafe({ live: false }), start = (await whatsappSettings(gate)).rev;
    const save = (url, over) => saveWhatsapp(gate, { provider: "bsp", fields: { url }, key: "bsp-key-123456", live: true, orderUpdates: true, reminders: true, rev: start, ...over }, { look });
    for (const url of ["http://api.example.com", "https://127.0.0.1/x", "https://[::1]/x", "https://inside.example.com", "https://me:pw@api.example.com", "nonsense"]) {
      await expect(save(url), url).rejects.toMatchObject({ status: 400 });
    }
    const { rev } = await save("https://api.example.com/send");
    await expect(save("https://evil.example.net/send", { key: "", rev })).rejects.toMatchObject({ status: 400 });
  });
  it("can't be switched on without a key", async () => {
    const { gate } = await cafe({ live: false }), { rev } = await whatsappSettings(gate);
    await expect(saveWhatsapp(gate, { provider: "meta", fields: { phoneId: "12345" }, key: "", live: true, rev })).rejects.toMatchObject({ status: 400 });
    expect((await whatsappSettings(gate)).demo).toBe(true);
  });
});

describe("offers", () => {
  it("take a clean code and a whole percent, and refuse a stale change", async () => {
    const { gate } = await cafe();
    const { id } = await addOffer(gate, { code: "monsoon10", percent: 10, active: true });
    await expect(addOffer(gate, { code: "MONSOON10", percent: 20, active: true })).rejects.toMatchObject({ status: 409 });
    for (const bad of [{ code: "A B", percent: 10 }, { code: "ABC", percent: 0 }, { code: "ABC", percent: 101 }]) await expect(addOffer(gate, bad)).rejects.toMatchObject({ status: 400 });
    await changeOffer(gate, id, { percent: 15, active: true, seen: { percent: 10, active: true } });
    await expect(changeOffer(gate, id, { percent: 20, active: true, seen: { percent: 10, active: true } })).rejects.toMatchObject({ status: 409 });
  });
  it("tell a guest nothing about other cafés, and stop someone trying codes", async () => {
    const one = await cafe(), two = await cafe(), ip = randomUUID();
    await addOffer(one.gate, { code: "SECRET20", percent: 20, active: true });
    await addOffer(one.gate, { code: "ASLEEP", percent: 20, active: false });
    const check = (who, code) => checkOffer({ tenantId: who.tenant.id, ip, code });
    expect(await check(one, "secret20")).toMatchObject({ valid: true, code: "SECRET20", percent: 20 });
    expect([await check(two, "SECRET20"), await check(one, "ASLEEP")]).toEqual([{ valid: false }, { valid: false }]);
    for (let i = 0; i < 58; i++) await check(one, `TRY${i}`);
    await expect(check(one, "SECRET20")).rejects.toMatchObject({ status: 429 });
  });
});
