import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addLead, addNote, changeLead, importOld, leadBoard, leadOf, previewOld, receiveEnquiry } from "../../modules/platform/leads";
import { CONSENT } from "../../modules/platform/leadRules";
import { addDays, dayRange, todayIst } from "../../modules/shared/time";
import { makeFixtures } from "./fixtures";

const { prisma } = await makeFixtures();
afterAll(() => prisma.$disconnect());

const onTeam = async (platformRole, data = {}) => {
  const email = `${platformRole}-${randomUUID()}@cravely.test`;
  const u = await prisma.user.create({ data: { email, password: "x", name: `${platformRole} person`, role: "superadmin", platformRole, ...data } });
  return { id: u.id, name: u.name, email, role: platformRole };
};
const tag = randomUUID().slice(0, 8);
const newLead = async (person, name = `Brew ${randomUUID().slice(0, 6)}`) =>
  (await addLead(person, { key: randomUUID(), cafe: name, name: "Priya", phone: "+91 98300 12345", email: `priya-${randomUUID()}@brew.in` })).id;
const refusal = (work) => work.then(() => null, (e) => e.status);

let ops, other;
beforeAll(async () => { [ops, other] = await Promise.all([onTeam("ops"), onTeam("owner")]); });

describe("two people on one lead", () => {
  it("lets one change win and tells the other to look again", async () => {
    const id = await newLead(ops);
    const both = await Promise.allSettled([
      changeLead(ops, id, { change: "stage", stage: "contacted", version: 1 }),
      changeLead(other, id, { change: "assign", assigneeId: other.id, version: 1 }),
    ]);
    expect(both.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(both.find((r) => r.status === "rejected").reason).toMatchObject({ status: 409, extra: { reason: "stale" } });
    const lead = await leadOf(ops, id);
    expect(lead.version).toBe(2);
    expect(lead.notes).toHaveLength(1);
  });

  it("keeps the notes of both", async () => {
    const id = await newLead(ops);
    await Promise.all([addNote(ops, id, { body: "Called, no answer" }), addNote(other, id, { body: "Sent the brochure" })]);
    const { notes, version } = await leadOf(ops, id);
    expect(notes.map((n) => n.body).sort()).toEqual(["Called, no answer", "Sent the brochure"]);
    expect(version).toBe(1);
  });

  it("adds a lead once when the button is pressed twice", async () => {
    const body = { key: randomUUID(), cafe: "Twice", name: "Priya", phone: "+91 98300 12345" };
    const [a, b] = await Promise.all([addLead(ops, body), addLead(ops, body)]);
    expect(a.id).toBe(b.id);
  });
});

describe("the history of a lead", () => {
  it("gets exactly one line for every change, and none when nothing changed", async () => {
    const id = await newLead(ops), day = addDays(todayIst(), 2);
    await changeLead(ops, id, { change: "assign", assigneeId: other.id, version: 1 });
    await changeLead(ops, id, { change: "next", nextStep: "Show the demo", remindOn: day, version: 2 });
    await changeLead(ops, id, { change: "stage", stage: "demo", version: 3 });
    expect(await changeLead(ops, id, { change: "stage", stage: "demo", version: 4 })).toEqual({ version: 4 });
    const { notes, remindAt, assignee } = await leadOf(ops, id);
    expect(notes.map((n) => n.kind).sort()).toEqual(["assign", "next", "stage"]);
    expect(remindAt).toEqual(dayRange(day).from);
    expect(assignee).toBe(other.name);
  });

  it("needs a reason to lose a lead and to open it again", async () => {
    const id = await newLead(ops);
    expect(await refusal(changeLead(ops, id, { change: "stage", stage: "lost", reason: " ", version: 1 }))).toBe(400);
    await changeLead(ops, id, { change: "stage", stage: "lost", reason: "Too expensive", version: 1 });
    expect(await leadOf(ops, id)).toMatchObject({ stage: "lost", lostReason: "Too expensive" });
    expect(await refusal(changeLead(ops, id, { change: "stage", stage: "contacted", version: 2 }))).toBe(400);
    await changeLead(ops, id, { change: "stage", stage: "contacted", reason: "New budget", version: 2 });
    expect(await leadOf(ops, id)).toMatchObject({ stage: "contacted", lostReason: null });
  });

  it("refuses an empty note, winning by hand, and people who can't take leads", async () => {
    const id = await newLead(ops);
    const [finance, gone] = await Promise.all([onTeam("finance"), onTeam("ops", { staffStatus: "disabled" })]);
    expect(await refusal(addNote(ops, id, { body: "  \n " }))).toBe(400);
    expect(await refusal(changeLead(ops, id, { change: "stage", stage: "won", version: 1 }))).toBe(400);
    for (const p of [finance, gone]) expect(await refusal(changeLead(ops, id, { change: "assign", assigneeId: p.id, version: 1 }))).toBe(400);
    expect(await refusal(changeLead(ops, id, { change: "constructor", version: 1 }))).toBe(400);
    const { notes, people } = await leadOf(ops, id);
    expect(notes).toEqual([]);
    expect(people.map((p) => p.id)).toEqual(expect.arrayContaining([ops.id, other.id]));
    expect(people.map((p) => p.id)).not.toEqual(expect.arrayContaining([finance.id]));
  });

  it("is closed after winning", async () => {
    const id = await newLead(ops);
    await prisma.lead.update({ where: { id }, data: { stage: "won" } });
    expect(await refusal(addNote(ops, id, { body: "One more thing" }))).toBe(409);
    for (const change of [{ change: "stage", stage: "lost", reason: "x" }, { change: "assign", assigneeId: null }, { change: "next", nextStep: "Call" }]) {
      expect(await refusal(changeLead(ops, id, { ...change, version: 1 }))).toBe(409);
    }
    expect(await leadOf(ops, id)).toMatchObject({ stage: "won", version: 1, notes: [] });
  });
});

describe("the list", () => {
  it("shows whoever is due first, then what moved last, and counts every stage", async () => {
    const name = `Due ${tag}`, ids = [];
    for (const n of ["later", "today", "overdue", "none"]) ids.push(await newLead(ops, `${name} ${n}`));
    const remind = (id, day) => prisma.lead.update({ where: { id }, data: { nextStep: "Call", remindAt: dayRange(day).from } });
    const today = todayIst();
    await remind(ids[0], addDays(today, 3)); await remind(ids[1], today); await remind(ids[2], addDays(today, -2));
    await changeLead(ops, ids[3], { change: "stage", stage: "demo", version: 1 });

    const board = await leadBoard(ops, { q: name });
    expect(board.rows.map((r) => r.cafe.split(" ").at(-1))).toEqual(["overdue", "today", "none", "later"]);
    expect(board).toMatchObject({ due: 2, counts: { open: 4, enquiry: 3, demo: 1, won: 0 } });
    expect((await leadBoard(ops, { q: name, stage: "demo" })).rows).toHaveLength(1);
    expect((await leadBoard(ops, { q: name, who: "nobody" })).rows).toHaveLength(0);
  });

  it("hides contact details from people who may only look", async () => {
    const id = await newLead(ops), looker = await onTeam("readonly");
    const { email, phone } = await leadOf(looker, id);
    expect(email).toMatch(/^p•••@/);
    expect(phone).toBe("•••••• 2345");
    expect((await leadBoard(looker, { q: "98300" })).rows).toHaveLength(0);
  });
});

describe("the form on the website", () => {
  const form = (change) => ({ name: "Priya Nair", email: `priya-${tag}@brew.in`, phone: "", cafe: "Brew", message: "Two outlets", ...change });

  it("keeps one lead when it is sent twice, also in the same moment", async () => {
    await Promise.all([receiveEnquiry(form()), receiveEnquiry(form())]);
    await receiveEnquiry(form({ cafe: " BREW " }));
    const mine = { where: { email: `priya-${tag}@brew.in` } };
    expect(await prisma.lead.findMany(mine)).toMatchObject([{ stage: "enquiry", source: "website", consent: CONSENT, assigneeId: null, message: "Two outlets" }]);
    await receiveEnquiry(form({ message: "And a third outlet" }));
    expect(await prisma.lead.count(mine)).toBe(2);
  });

  it("writes no contact details into the audit log", async () => {
    const lead = await prisma.lead.findFirst({ where: { email: `priya-${tag}@brew.in` } });
    const entries = await prisma.auditLog.findMany({ where: { action: "lead.create", meta: { contains: lead.id } } });
    expect(entries).toHaveLength(1);
    expect(JSON.stringify(entries)).not.toMatch(/@|Priya/);
  });
});

describe("old enquiries from the audit log", () => {
  it("come in once, with only what was written down", async () => {
    await importOld(ops); // whatever an earlier run left behind
    const at = new Date("2026-08-01T10:00:00Z"), mail = (n) => `${n}-${tag}@old.in`;
    const line = (n, target, name) => prisma.auditLog.create({ data: { action: "lead.enquiry", actorEmail: mail(n), target, meta: JSON.stringify({ name, phone: "", message: "" }), createdAt: at } });
    await line("full", "Chai Point", "Ravi"); await line("bare", mail("bare"), undefined); await line("known", "Known Café", "Mira");
    // For a while the form wrote a lead as well.
    await prisma.lead.create({ data: { cafe: "Known Café", name: "Mira", email: mail("known"), createdAt: new Date(at.getTime() + 900) } });

    expect((await previewOld()).rows).toHaveLength(2);
    const results = await Promise.all([importOld(ops), importOld(other)]);
    expect(results.map((r) => r.added).sort()).toEqual([0, 2]);
    expect(await importOld(ops)).toEqual({ added: 0 });

    const leads = await prisma.lead.findMany({ where: { email: { endsWith: `${tag}@old.in` } }, orderBy: { email: "asc" } });
    expect(leads).toMatchObject([
      { email: mail("bare"), cafe: "", name: "", phone: "", createdAt: at }, { email: mail("full"), cafe: "Chai Point", name: "Ravi", createdAt: at }, { email: mail("known") },
    ]);
    expect(await leadOf(ops, leads[1].id)).toMatchObject({ notes: [{ kind: "system" }] });
  });
});
