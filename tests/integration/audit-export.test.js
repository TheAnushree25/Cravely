import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it, vi } from "vitest";
import { auditCsv, auditPage, details, sentence } from "../../modules/platform/audit";
import { parseCsv } from "../../modules/shared/csv";
import { addDays, dayRange, todayIst } from "../../modules/shared/time";
import { makeFixtures } from "./fixtures";

vi.setConfig({ testTimeout: 60_000 }); // a busy computer is slow, not wrong
const { prisma, a, b } = await makeFixtures();
afterAll(() => prisma.$disconnect());

const onTeam = async (name, platformRole = "owner") => {
  const u = await prisma.user.create({ data: { email: `${randomUUID()}@cravely.test`, password: "x", name, role: "superadmin", platformRole } });
  return { id: u.id, name: u.name, email: u.email, role: platformRole };
};
const write = (person, entries) => prisma.auditLog.createMany({
  data: entries.map((e) => ({ actorId: person.id, actorEmail: person.email, actorRole: person.role, action: "tenant.update", target: a.slug, tenantId: a.id, ...e })),
});
const read = async (stream) => new Response(stream).text();
const linesOf = async (person, filters, options) => parseCsv(await read(await auditCsv(person, filters, options)));
const refused = (work) => work.then(() => null, (e) => e.status);

describe("the download", () => {
  it("holds every entry once and in order, far beyond the old limit of 500", async () => {
    const person = await onTeam("Asha"), start = Date.now() - 3_600_000;
    // Many at the same moment, so the order has to come from more than the time.
    await write(person, Array.from({ length: 1230 }, (_, i) => ({ target: `entry ${i}`, createdAt: new Date(start + Math.floor(i / 100) * 1000) })));
    const rows = await linesOf(person, { person: person.id }, { batch: 100 });
    const entries = rows.slice(1);
    expect(entries).toHaveLength(1230);
    expect(new Set(entries.map((r) => r.at(-1))).size).toBe(1230);
    const times = entries.map((r) => r[0]);
    expect(times).toEqual([...times].sort().reverse());
    expect(rows[0][0].replace(/^\uFEFF/, "")).toBe("When (India time)");
    const [logged] = await prisma.auditLog.findMany({ where: { actorId: person.id, action: "audit.export" } });
    expect(JSON.parse(logged.meta)).toEqual({ entries: 1230, person: person.id });
  });

  it("says so when there is more than fits", async () => {
    const person = await onTeam("Ravi");
    await write(person, Array.from({ length: 30 }, (_, i) => ({ target: `entry ${i}` })));
    const rows = (await linesOf(person, { person: person.id }, { most: 20, batch: 7 })).slice(1);
    expect(rows).toHaveLength(21);
    expect(rows.at(-1)[0]).toMatch(/Only the newest 20 entries/);
    expect((await linesOf(person, { person: person.id, kind: "cafes" }, { most: 30, batch: 10 })).slice(1)).toHaveLength(30);
  });

  it("can't be turned into a formula, and hands out no secrets", async () => {
    const person = await onTeam("=1+1");
    const secrets = { token: "tok_secret", apiKey: "sk-secret", nested: { password: "hunter2" }, link: "https://cravely.test/open?token=abc123", to: "priya@mail.in", phone: "+919830012345" };
    await write(person, [
      { action: "plan.update", target: "=HYPERLINK(\"http://evil.test\",\"hi\")", tenantId: null },
      { action: "x.y", target: "\t=1+1" }, { action: "x.y", target: " @SUM(A1)" }, { action: "x.y", target: "two\r\nlines, \"quoted\"" },
      { action: "x.y", target: "z", meta: JSON.stringify(secrets) },
    ]);
    const text = await read(await auditCsv(person, { person: person.id }));
    for (const secret of ["tok_secret", "sk-secret", "hunter2", "abc123", "priya@mail.in", "9830012345"]) expect(text).not.toContain(secret);
    const rows = parseCsv(text).slice(1);
    expect(rows).toHaveLength(5);
    for (const cell of rows.flat()) expect(cell).not.toMatch(/^\s*[=+@\t-]/);
  });

  it("stops somebody who keeps downloading", async () => {
    const person = await onTeam("Busy"), answers = [];
    for (let i = 0; i < 21; i++) answers.push(await refused(auditCsv(person, { person: person.id }).then((s) => s.cancel())));
    expect(answers).toEqual([...Array(20).fill(null), 429]);
  });
});

describe("the page", () => {
  it("turns pages without showing an entry twice or leaving one out", async () => {
    const person = await onTeam("Meera"), at = new Date();
    await write(person, Array.from({ length: 120 }, (_, i) => ({ target: `entry ${i}`, createdAt: at })));
    const seen = [];
    for (let after = null; ;) {
      const { rows, next } = await auditPage({ person: person.id, after });
      seen.push(...rows.map((r) => r.id));
      if (!next) break;
      after = next;
    }
    expect([seen.length, new Set(seen).size]).toEqual([120, 120]);
  });

  it("finds entries by person, kind, café and day", async () => {
    const [one, two] = [await onTeam("One"), await onTeam("Two")], yesterday = addDays(todayIst(), -1);
    await write(one, [
      { action: "subscription.change" }, { action: "tenant.suspend", target: b.slug, tenantId: b.id },
      { action: "lead.create", target: "Brew", tenantId: null, createdAt: dayRange(yesterday).from },
    ]);
    await write(two, [{ action: "subscription.change" }]);
    const says = async (filters) => (await auditPage({ person: one.id, ...filters })).rows.map((r) => r.says).sort();
    expect(await says({})).toEqual(["added the lead Brew", "changed the plan of Alpha Cafe", "suspended Beta Cafe"]);
    expect(await says({ kind: "billing" })).toEqual(["changed the plan of Alpha Cafe"]);
    expect(await says({ cafe: b.slug })).toEqual(["suspended Beta Cafe"]);
    expect(await says({ cafe: "%" })).toEqual([]);
    expect(await says({ from: yesterday, to: yesterday })).toEqual(["added the lead Brew"]);
    expect(await says({ from: todayIst() })).toHaveLength(2);
    for (const filters of [{ kind: "nothing" }, { from: "2026-02-30" }, { from: todayIst(), to: yesterday }]) expect(await refused(auditPage(filters))).toBe(400);
  });
});

describe("the words", () => {
  it("reads as a sentence, also without a name or for an action nobody described yet", () => {
    expect(sentence("subscription.change", { it: "blue", cafe: "Blue Tokai" })).toBe("changed the plan of Blue Tokai");
    expect(sentence("support.close", { it: "#12 Printer", cafe: "Blue Tokai" })).toBe("closed ticket #12 Printer for Blue Tokai");
    expect(sentence("announcement.publish", { it: "cmb1x2y3z0000abcdefghijkl" })).toBe("sent the announcement");
    expect(sentence("platform.settings", { it: "invoice" })).toBe("changed the invoice settings");
    expect(sentence("menu.item_moved", { it: "Latte", cafe: "Blue Tokai" })).toBe("menu item moved: Latte at Blue Tokai");
  });

  it("shows details as lines, and survives broken ones", () => {
    expect(details(JSON.stringify({ trialDays: 14, changed: ["taxPct", "issuer"], from: null, ok: true, price: { before: 1, after: 2 } }))).toEqual([
      { label: "Trial days", value: "14" }, { label: "Changed", value: "tax pct, issuer" }, { label: "From", value: "none" }, { label: "Ok", value: "yes" },
      { label: "Price, before", value: "1" }, { label: "Price, after", value: "2" },
    ]);
    expect(details("{broken")).toEqual([]);
    expect(details(null)).toEqual([]);
  });
});
