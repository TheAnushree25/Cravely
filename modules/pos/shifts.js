import { prisma } from "@/lib/db";
import { logActivity } from "@/modules/activity/service";
import { AppError, notFound, text } from "@/modules/shared/errors";
import { withIdempotency } from "@/modules/shared/idempotency";
import { bumpRev } from "@/modules/shared/live";
import { formatPaise } from "@/modules/shared/money";
import { drawerTotals, openShiftFor, recordMove } from "./drawer";

function rupees(value, what, min = 0) {
  if (!Number.isSafeInteger(value) || value < min || value > 10_000_000) throw new AppError(`Enter ${what} in whole rupees.`);
  return value;
}

// Sales and counter payments take the same lock on the outlet before they are paid, so a
// till can't close in the middle of one.
const atOutlet = (branchId, work) => prisma.$transaction(async (tx) => { await bumpRev(tx, branchId); return work(tx); }, { timeout: 15_000 });

export function openTill({ gate, branchId, openingFloat }) {
  const float = rupees(openingFloat, "the cash you start with");
  return atOutlet(branchId, async (tx) => {
    if (await openShiftFor(tx, branchId)) throw new AppError("The till is already open at this outlet.", 409);
    const shift = await tx.tillShift.create({ data: {
      tenantId: gate.tenantId, branchId, openedAt: new Date(), openedById: gate.staff.id, openedByName: gate.staff.name,
      openingFloat: float, openingFloatPaise: float * 100,
    } });
    await logActivity({ tx, gate, branchId, action: "pos.shift.open", target: formatPaise(float * 100) });
    return { id: shift.id };
  });
}

export function closeTill({ gate, branchId, shiftId, countedCash, note }) {
  const counted = rupees(countedCash, "the cash you counted");
  const why = text(note, 200);
  return atOutlet(branchId, async (tx) => {
    const shift = await openShiftFor(tx, branchId);
    if (!shift || (shiftId && shift.id !== shiftId)) throw new AppError("This shift is already closed.", 409);
    const totals = await drawerTotals(tx, shift);
    const variancePaise = counted * 100 - totals.expectedPaise;
    if (variancePaise && !why) {
      throw new AppError(`The drawer is ${formatPaise(Math.abs(variancePaise))} ${variancePaise < 0 ? "short" : "over"}. Count again, or write down why.`, 409, { code: "EXPLAIN", variancePaise });
    }
    await tx.tillShift.update({ where: { id: shift.id }, data: {
      closedAt: new Date(), closedById: gate.staff.id, closedByName: gate.staff.name, countedCash: counted, note: why,
      cashSales: totals.cashSalesPaise / 100, expectedCash: totals.expectedPaise / 100, variance: variancePaise / 100,
    } });
    await logActivity({ tx, gate, branchId, action: "pos.shift.close", target: formatPaise(counted * 100), meta: { difference: variancePaise / 100, note: why } });
    return { id: shift.id, ...totals, countedPaise: counted * 100, variancePaise };
  });
}

// Cash put into the drawer (change from the bank) or taken out of it (milk from next door).
export function moveCash({ gate, branchId, kind, amount, reason, key }) {
  if (!["cash_in", "cash_out"].includes(kind)) throw new AppError("Choose whether cash goes in or out.");
  const value = rupees(amount, "the amount", 1);
  const why = text(reason, 160);
  if (!why) throw new AppError("Say what the cash was for.");
  return withIdempotency({ tenantId: gate.tenantId, scope: "pos", actorKey: gate.staff.id, operation: "cash", key, payload: { branchId, kind, amount: value, reason: why } }, async (tx) => {
    await bumpRev(tx, branchId);
    const shift = await openShiftFor(tx, branchId);
    if (!shift) throw new AppError("Open the till first.", 409, { code: "SHIFT_CLOSED" });
    if (kind === "cash_out" && value * 100 > (await drawerTotals(tx, shift)).expectedPaise) throw new AppError("There isn't that much cash in the drawer.", 409);
    const move = await recordMove(tx, { gate, branchId, shift, kind, amountPaise: (kind === "cash_in" ? 1 : -1) * value * 100, reason: why });
    await logActivity({ tx, gate, branchId, action: "pos.cash", target: `${kind === "cash_in" ? "In" : "Out"} ${formatPaise(value * 100)}`, meta: { reason: why } });
    return { id: move.id };
  });
}

const shiftView = (s) => ({
  id: s.id, openedAt: s.openedAt, openedBy: s.openedByName, closedAt: s.closedAt, closedBy: s.closedByName, floatPaise: s.openingFloatPaise ?? s.openingFloat * 100,
  ...(s.closedAt ? { expectedPaise: s.expectedCash * 100, countedPaise: s.countedCash * 100, variancePaise: s.variance * 100, cashSalesPaise: s.cashSales * 100, note: s.note } : {}),
});

const PAGE = 20;

// The open shift with the cash moved so far, and the ones before it. What the drawer should
// hold is only shown once it has been counted.
export async function tillState({ gate, branch, cursor }) {
  const shift = await openShiftFor(prisma, branch.id);
  const moves = shift ? await prisma.tillAdjustment.findMany({ where: { shiftId: shift.id, kind: { in: ["cash_in", "cash_out"] } }, orderBy: { createdAt: "desc" }, take: 30 }) : [];
  if (cursor && !(await prisma.tillShift.findFirst({ where: { id: cursor, branchId: branch.id } }))) throw notFound("That shift");
  const past = await prisma.tillShift.findMany({
    where: { tenantId: gate.tenantId, branchId: branch.id, closedAt: { not: null } }, orderBy: [{ closedAt: "desc" }, { id: "desc" }],
    take: PAGE + 1, ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
  });
  return {
    branch: { id: branch.id, name: branch.name },
    open: shift && { ...shiftView(shift), moves: moves.map((m) => ({ id: m.id, kind: m.kind, amountPaise: m.amountPaise, reason: m.reason, by: m.actorName, at: m.createdAt })) },
    past: past.slice(0, PAGE).map(shiftView), next: past.length > PAGE ? past[PAGE - 1].id : null,
  };
}
