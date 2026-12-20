import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it, vi } from "vitest";
import { makeFixtures } from "./fixtures";
import * as exportRoute from "../../app/api/super/billing/export/route";
import * as invoicesRoute from "../../app/api/super/billing/invoices/route";
import * as invoiceRoute from "../../app/api/super/billing/invoices/[id]/route";
import * as pdfRoute from "../../app/api/super/billing/invoices/[id]/pdf/route";
import * as voidRoute from "../../app/api/super/billing/invoices/[id]/void/route";
import * as paymentsRoute from "../../app/api/super/billing/payments/route";
import * as planExportRoute from "../../app/api/super/plans/export/route";
import { audienceForRole } from "../../modules/access/sessions";
import { invoiceOf, issueInvoice, nextInvoices, recordPayment, voidInvoice } from "../../modules/platform/billing";
import { addMonths } from "../../modules/platform/billingRules";
import { refreshLate, startSubscription, subscriptionOf } from "../../modules/platform/subscriptions";
import { parseCsv } from "../../modules/shared/csv";
import { addDays, todayIst } from "../../modules/shared/time";

const now = vi.hoisted(() => ({ session: null }));
vi.mock("next-auth", () => ({ default: () => {}, getServerSession: async () => now.session }));
vi.mock("@/lib/tenant", () => ({ getHostTenant: async () => null }));

const { prisma } = await makeFixtures();
afterAll(() => prisma.$disconnect());

const today = todayIst(), person = { id: "finance", name: "Fin", email: "fin@cravely.test", role: "finance" };
const plan = await prisma.plan.create({ data: { code: `growth-${randomUUID()}`, name: "Growth", price: 4999, pricePaise: 499900, maxBranches: 3, maxStaff: 20 } });
async function cafe(name = "Corner Cafe", planCode = plan.code) {
  const made = await prisma.tenant.create({ data: { name, slug: `c-${randomUUID()}`, status: "active" } });
  await prisma.$transaction((tx) => startSubscription(tx, { tenantId: made.id, planCode, person }));
  return made;
}
const issue = (c, over) => issueInvoice(person, { tenantId: c.id, from: today, dueOn: addDays(today, 7), key: randomUUID(), ...over });
const pay = (invoiceId, over) => recordPayment(person, { invoiceId, amount: 1000, method: "upi", reference: `R-${randomUUID()}`, paidOn: today, key: randomUUID(), ...over });
const row = (id) => prisma.platformInvoice.findUnique({ where: { id }, include: { payments: true } });
const number = (no) => Number(no.split("-").at(-1));
const ended = (tries) => tries.map((t) => t.status).sort();

describe("issuing an invoice", () => {
  it("gives out the next number each time, also when four people issue at once", async () => {
    const cafes = await Promise.all([cafe(), cafe(), cafe(), cafe()]);
    const made = await Promise.all(cafes.map((c) => issue(c)));
    const numbers = made.map((m) => number(m.no)).sort((a, b) => a - b);
    expect(numbers).toEqual([0, 1, 2, 3].map((n) => numbers[0] + n));
    expect(made[0].no).toMatch(new RegExp(`^CRV-${today.slice(0, 4)}-\\d{4}$`));
    await prisma.platformSetting.create({ data: { key: "invoice.prefix", value: "CAFE", updatedBy: "test" } });
    const other = await issue(await cafe());
    await prisma.platformSetting.delete({ where: { key: "invoice.prefix" } });
    expect(other.no).toBe(`CAFE-${today.slice(0, 4)}-${String(numbers[3] + 1).padStart(4, "0")}`);
  });

  it("makes one invoice when the same form arrives twice, and never bills a day twice", async () => {
    const c = await cafe(), key = randomUUID();
    const [one, two] = await Promise.all([issue(c, { key }), issue(c, { key })]);
    expect(two).toEqual(one);
    await expect(issue(c)).rejects.toMatchObject({ status: 409 });
    await expect(issue(c, { from: addDays(today, 10) })).rejects.toMatchObject({ status: 409 });
    expect((await nextInvoices()).cafes.find((x) => x.id === c.id)).toMatchObject({ from: addMonths(today, 1), ready: false, total: 5899 });
    await issue(c, { from: addMonths(today, 1) });
    expect(await prisma.platformInvoice.count({ where: { tenantId: c.id } })).toBe(2);
    await voidInvoice(person, one.id, { reason: "Wrong address" });
    expect((await issue(c)).no).not.toBe(one.no);
  });

  it("keeps rupees and paise in step, and what it says when everything else changes later", async () => {
    const own = await prisma.plan.create({ data: { code: `own-${randomUUID()}`, name: "Own", price: 1999 } });
    const c = await cafe("First name", own.code);
    await prisma.tenant.update({ where: { id: c.id }, data: { address: "1 First Street", gstin: "29ABCDE1234F1Z5" } });
    const { id } = await issue(c);
    expect(await row(id)).toMatchObject({ amount: 1999, tax: 360, total: 2359, amountPaise: 199900, taxPaise: 36000, totalPaise: 235900, paidPaise: 0 });
    const before = await invoiceOf(id);
    expect(before).toMatchObject({ billTo: { name: "First name", address: "1 First Street", gstin: "29ABCDE1234F1Z5" }, lines: [{ label: "Own plan, 1 month", amount: 1999 }], taxPct: 18 });
    await prisma.tenant.update({ where: { id: c.id }, data: { name: "Second name", address: "2 Second Street", gstin: null } });
    await prisma.plan.update({ where: { code: own.code }, data: { name: "Other", price: 9 } });
    await prisma.platformSetting.upsert({ where: { key: "invoice.issuer" }, create: { key: "invoice.issuer", value: "Another company", updatedBy: "test" }, update: { value: "Another company" } });
    const after = await invoiceOf(id);
    await prisma.platformSetting.delete({ where: { key: "invoice.issuer" } });
    expect(after).toEqual({ ...before, cafe: "Second name" });
  });
});

describe("collecting an invoice", () => {
  it("never takes more than what is open, also when two payments arrive together", async () => {
    const { id, total } = await issue(await cafe());
    expect(ended(await Promise.allSettled([pay(id, { amount: 4000 }), pay(id, { amount: 4000 })]))).toEqual(["fulfilled", "rejected"]);
    expect(await invoiceOf(id)).toMatchObject({ state: "open", paid: 4000, open: total - 4000 });
    expect(await pay(id, { amount: total - 4000 })).toMatchObject({ open: 0, status: "paid" });
    const paid = await row(id);
    expect(paid).toMatchObject({ status: "paid", paid: total, paidPaise: paid.totalPaise });
    expect(paid.payments.reduce((sum, p) => sum + p.amountPaise, 0)).toBe(paid.totalPaise);
    expect(paid.payments[0]).toMatchObject({ recordedBy: person.email, actorRole: "finance" });
    await expect(pay(id, { amount: 1 })).rejects.toMatchObject({ status: 409 });
  });

  it("takes a reference once: the same facts return the first payment, other facts are refused", async () => {
    const { id } = await issue(await cafe()), facts = { amount: 2000, method: "bank", reference: "UTR-77" };
    const [a, b] = await Promise.all([pay(id, facts), pay(id, { ...facts, reference: "utr-77" })]);
    expect(a.paymentId).toBe(b.paymentId);
    expect([a.again, b.again].filter(Boolean)).toHaveLength(1);
    await expect(pay(id, { ...facts, amount: 2500 })).rejects.toMatchObject({ status: 409 });
    await expect(pay(id, { ...facts, paidOn: addDays(today, -1) })).rejects.toMatchObject({ status: 409 });
    expect(await pay(id, { ...facts, method: "cheque" })).toMatchObject({ paid: 4000 });
    const cash = { amount: 100, method: "cash", reference: "", key: randomUUID() };
    const [x, y] = await Promise.all([pay(id, cash), pay(id, cash)]);
    expect(y).toEqual(x);
    expect((await row(id)).payments).toHaveLength(3);
  });

  it("refuses amounts, days and references that can't be right", async () => {
    const { id } = await issue(await cafe());
    const wrong = [
      { amount: 0 }, { amount: -5 }, { amount: 10.5 }, { amount: "abc" }, { amount: 999999 }, { method: "barter" }, { method: "toString" },
      { reference: " " }, { paidOn: addDays(today, 1) }, { paidOn: "2026-02-31" }, { key: "" },
    ];
    for (const part of wrong) await expect(pay(id, part), JSON.stringify(part)).rejects.toMatchObject({ status: 400 });
    expect(await row(id)).toMatchObject({ paid: 0, payments: [] });
    await expect(pay("nothing")).rejects.toMatchObject({ status: 404 });
  });

  it("ends a void and a payment at the same moment in one of them, never both", async () => {
    for (const c of [await cafe(), await cafe(), await cafe()]) {
      const { id } = await issue(c);
      expect(ended(await Promise.allSettled([voidInvoice(person, id, { reason: "Wrong plan" }), pay(id)]))).toEqual(["fulfilled", "rejected"]);
      const after = await row(id);
      expect(after.payments).toHaveLength(after.status === "void" ? 0 : 1);
    }
  });

  it("voids once, with a reason, and keeps the number", async () => {
    const { id, no } = await issue(await cafe());
    await expect(voidInvoice(person, id, { reason: "  " })).rejects.toMatchObject({ status: 400 });
    await voidInvoice(person, id, { reason: "Sent twice" });
    await voidInvoice(person, id, { reason: "Sent twice" });
    await expect(voidInvoice(person, id, { reason: "Something else" })).rejects.toMatchObject({ status: 409 });
    expect(await invoiceOf(id)).toMatchObject({ no, state: "void", open: 0, voidReason: "Sent twice" });
    expect(await prisma.auditLog.count({ where: { action: "billing.void", target: no } })).toBe(1);
  });

  it("calls a café late once an invoice is overdue, and settled when it is paid", async () => {
    const c = await cafe(), { id, total } = await issue(c);
    const stored = async () => (await prisma.subscription.findUnique({ where: { tenantId: c.id } })).status;
    await prisma.platformInvoice.update({ where: { id }, data: { dueAt: new Date(Date.now() - 1000) } });
    expect((await subscriptionOf(c.id)).subscription.state).toBe("past_due");
    await refreshLate({ tenantId: c.id });
    expect(await stored()).toBe("past_due");
    await pay(id, { amount: total - 1 });
    expect(await stored()).toBe("past_due");
    await pay(id, { amount: 1 });
    expect(await stored()).toBe("active");
  });
});

describe("who may do what", () => {
  const call = (handler, { path = "", body, id } = {}) =>
    handler(new Request(`http://admin.test/x${path}`, body && { method: "POST", body: JSON.stringify(body) }), { params: Promise.resolve({ id }) });
  async function signIn(platformRole) {
    const user = await prisma.user.create({ data: { email: `${platformRole}-${randomUUID()}@cravely.test`, password: "x", role: "superadmin", platformRole } });
    now.session = { user: { id: user.id, epoch: 0, signedInAt: Date.now(), audience: audienceForRole("superadmin"), tenantId: null } };
  }

  it("lets finance and owners change billing, support and view only look, and operations see none of it", async () => {
    const { id } = await issue(await cafe());
    const payment = () => ({ invoiceId: id, amount: 10, method: "upi", reference: randomUUID(), paidOn: today, key: randomUUID() });
    for (const [role, look, change] of [["owner", 200, 200], ["finance", 200, 200], ["support", 200, 403], ["readonly", 200, 403], ["ops", 403, 403]]) {
      await signIn(role);
      const seen = [await call(invoicesRoute.GET), await call(invoiceRoute.GET, { id }), await call(paymentsRoute.GET), await call(pdfRoute.GET, { id }), await call(exportRoute.GET, { path: "?list=payments" })];
      expect(seen.map((r) => r.status), role).toEqual(Array(5).fill(look));
      expect((await call(paymentsRoute.POST, { body: payment() })).status, role).toBe(change);
      if (change === 403) {
        expect((await call(invoicesRoute.POST, { body: {} })).status, role).toBe(403);
        expect((await call(voidRoute.POST, { id, body: { reason: "x" } })).status, role).toBe(403);
      }
    }
    await signIn("support");
    expect((await call(planExportRoute.GET)).status).toBe(403);
    now.session = null;
    expect((await call(exportRoute.GET)).status).toBe(401);
  });

  it("puts the same numbers on the screen, in the file and in the PDF, and notes who took them", async () => {
    const name = `Café Ünïque ${randomUUID().slice(0, 8)}`, { id, no, total } = await issue(await cafe(name));
    await pay(id, { amount: 899 });
    const gone = await issue(await cafe(name));
    await voidInvoice(person, gone.id, { reason: "Test" });
    await signIn("finance");
    const text = await (await call(exportRoute.GET, { path: `?list=invoices&q=${encodeURIComponent(name)}` })).text();
    const [head, ...rows] = parseCsv(text);
    const cell = (label) => rows[0][head.indexOf(label)];
    expect(rows).toHaveLength(1);
    expect([cell("Invoice"), cell("Café"), cell("Total"), cell("Paid"), cell("Open")]).toEqual([no, name, String(total), "899", String(total - 899)]);
    expect(await invoiceOf(id)).toMatchObject({ total, paid: 899, open: total - 899 });
    const file = await call(pdfRoute.GET, { id });
    expect(file.headers.get("content-disposition")).toContain(`${no}.pdf`);
    expect(Buffer.from(await file.arrayBuffer()).subarray(0, 5).toString()).toBe("%PDF-");
    expect(await prisma.auditLog.count({ where: { action: "billing.pdf", target: no } })).toBe(1);
    expect(await prisma.auditLog.count({ where: { action: "billing.export", actorId: now.session.user.id } })).toBe(1);
  });
});
