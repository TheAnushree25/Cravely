import { prisma } from "@/lib/db";
import { logActivity } from "@/modules/activity/service";
import { AppError } from "@/modules/shared/errors";
import { parseJson } from "@/modules/shared/json";
import { bumpRev } from "@/modules/shared/live";
import { dayRange, isDateStr, longDay, todayIst } from "@/modules/shared/time";

const paiseOf = (o, key) => o[`${key}Paise`] ?? (o[key] || 0) * 100;
const sum = (list, read) => list.reduce((s, x) => s + read(x), 0);
const total = (list) => ({ count: list.length, paise: sum(list, (o) => paiseOf(o, "total")) });

function byMethod(list, method, paise) {
  const out = {};
  for (const x of list) {
    const m = (out[method(x) || "other"] ||= { count: 0, paise: 0 });
    m.count++; m.paise += paise(x);
  }
  return out;
}

// One day at one outlet. A sale counts on the day it was paid, also when the bill is voided
// later; what went back to guests counts on the day it went back. Every sale is in exactly
// one of the three channels: rung up at the till, ordered by phone and paid at the counter,
// or paid online. Money that came through the gateway is never counted as cash.
export async function daySummary({ tenantId, branchId, date, db = prisma }) {
  const { from, to } = dayRange(date);
  const here = { tenantId, branchId };
  const [paid, moves, unpaid, shifts] = await Promise.all([
    db.order.findMany({
      where: { ...here, paidAt: { gte: from, lt: to } }, orderBy: { paidAt: "asc" },
      select: {
        id: true, source: true, payment: true, paymentMethod: true, invoiceNo: true, total: true, totalPaise: true, tax: true, taxPaise: true, cgst: true, cgstPaise: true, sgst: true, sgstPaise: true,
        discount: true, discountPaise: true, loyaltyDiscount: true, loyaltyDiscountPaise: true, reward: true, rewardPaise: true,
      },
    }),
    db.tillAdjustment.findMany({ where: { ...here, date }, orderBy: { createdAt: "asc" } }),
    db.order.findMany({ where: { ...here, createdAt: { gte: from, lt: to }, paymentStatus: "pending", status: { not: "cancelled" } }, select: { total: true, totalPaise: true } }),
    db.tillShift.findMany({ where: { ...here, openedAt: { lt: to }, OR: [{ closedAt: null }, { closedAt: { gte: from } }] }, orderBy: { openedAt: "asc" } }),
  ]);
  const till = paid.filter((o) => o.source === "pos");
  const online = paid.filter((o) => o.source !== "pos" && o.payment === "online");
  const counter = paid.filter((o) => o.source !== "pos" && o.payment !== "online");
  const back = moves.filter((m) => ["void", "refund"].includes(m.kind));
  const money = (kind) => moves.filter((m) => m.kind === kind);
  const numbers = await db.order.findMany({ where: { id: { in: back.map((m) => m.orderId).filter(Boolean) } }, select: { id: true, invoiceNo: true, orderNo: true } });
  const noOf = (m) => { const o = numbers.find((x) => x.id === m.orderId); return o?.invoiceNo || o?.orderNo || ""; };
  const entry = (m) => ({ no: noOf(m), paise: Math.abs(m.amountPaise), method: m.method, reason: m.reason, by: m.actorName, approvedBy: m.approverName || "" });

  const sales = total(paid), backPaise = -sum(back, (m) => m.amountPaise);
  return {
    sales, backPaise, netPaise: sales.paise - backPaise,
    channels: { till: total(till), counter: total(counter), online: total(online) },
    tenders: byMethod([...till, ...counter], (o) => o.paymentMethod || o.payment, (o) => paiseOf(o, "total")),
    returned: byMethod(back, (m) => m.method, (m) => -m.amountPaise),
    taxPaise: sum(paid, (o) => paiseOf(o, "tax")), cgstPaise: sum(paid, (o) => paiseOf(o, "cgst")), sgstPaise: sum(paid, (o) => paiseOf(o, "sgst")),
    discountPaise: sum(paid, (o) => paiseOf(o, "discount")), rewardPaise: sum(paid, (o) => paiseOf(o, "loyaltyDiscount") + paiseOf(o, "reward")),
    invoices: till.length ? { first: till[0].invoiceNo, last: till[till.length - 1].invoiceNo, count: till.length } : null,
    voids: money("void").map(entry), refunds: money("refund").map(entry),
    cashInPaise: sum(money("cash_in"), (m) => m.amountPaise), cashOutPaise: -sum(money("cash_out"), (m) => m.amountPaise),
    unpaid: total(unpaid),
    shifts: shifts.map((s) => ({
      id: s.id, openedAt: s.openedAt, openedBy: s.openedByName, closedAt: s.closedAt, closedBy: s.closedByName || "",
      ...(s.closedAt ? { expectedPaise: s.expectedCash * 100, countedPaise: s.countedCash * 100, variancePaise: s.variance * 100, note: s.note } : {}),
    })),
  };
}

const stillOpen = (db, branchId, date) => db.tillShift.findFirst({ where: { branchId, closedAt: null, openedAt: { lt: dayRange(date).to } }, select: { id: true } });

function readable(date) {
  if (!isDateStr(date)) throw new AppError("Choose a day.");
  if (date > todayIst()) throw new AppError("That day hasn't happened yet.");
  return date;
}

// The day as it stands, or as it was when it was closed. Anything that still changed after
// closing is shown next to it, never mixed in.
export async function dayState({ gate, branch, date = todayIst() }) {
  const day = readable(date);
  const [live, close, open] = await Promise.all([
    daySummary({ tenantId: gate.tenantId, branchId: branch.id, date: day }),
    prisma.dayClose.findUnique({ where: { branchId_date: { branchId: branch.id, date: day } } }),
    stillOpen(prisma, branch.id, day),
  ]);
  const frozen = close && parseJson(close.summary, null);
  const after = frozen && { sales: { count: live.sales.count - frozen.sales.count, paise: live.sales.paise - frozen.sales.paise }, backPaise: live.backPaise - frozen.backPaise };
  return {
    date: day, today: todayIst(), branch: { id: branch.id, name: branch.name }, summary: frozen || live,
    closed: close && { by: close.closedByName, at: close.createdAt }, shiftOpen: !!open,
    after: after && (after.sales.count || after.sales.paise || after.backPaise) ? after : null,
  };
}

// Freezes the day. Once, and only when every drawer of that day has been counted.
export async function closeDay({ gate, branch, date }) {
  const day = readable(date);
  return prisma.$transaction(async (tx) => {
    await bumpRev(tx, branch.id); // sales and shifts wait for the same lock
    if (await tx.dayClose.findUnique({ where: { branchId_date: { branchId: branch.id, date: day } } })) throw new AppError("This day is already closed.", 409);
    if (await stillOpen(tx, branch.id, day)) throw new AppError("Close the till first. The drawer has to be counted before the day is.", 409, { code: "SHIFT_OPEN" });
    const summary = await daySummary({ tenantId: gate.tenantId, branchId: branch.id, date: day, db: tx });
    const close = await tx.dayClose.create({ data: { tenantId: gate.tenantId, branchId: branch.id, date: day, summary: JSON.stringify(summary), closedById: gate.staff.id, closedByName: gate.staff.name } });
    await logActivity({ tx, gate, branchId: branch.id, action: "pos.day.close", target: longDay(day), meta: { sales: summary.sales.paise / 100, bills: summary.sales.count } });
    return { id: close.id };
  }, { timeout: 20_000 });
}
