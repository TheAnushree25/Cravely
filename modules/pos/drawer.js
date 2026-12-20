import { todayIst } from "@/modules/shared/time";

export const openShiftFor = (db, branchId) => db.tillShift.findFirst({ where: { branchId, closedAt: null } });

// What should be in the drawer. A cash sale counts for the shift it was paid in, also when
// the bill is voided later; the money handed back is its own entry on the shift it left.
export async function drawerTotals(db, shift) {
  const sales = await db.order.aggregate({ where: { shiftId: shift.id, paymentMethod: "cash", paidAt: { not: null } }, _sum: { total: true }, _count: true });
  const moves = await db.tillAdjustment.groupBy({ by: ["kind"], where: { shiftId: shift.id, method: "cash" }, _sum: { amountPaise: true } });
  const moved = (...kinds) => moves.filter((m) => kinds.includes(m.kind)).reduce((sum, m) => sum + m._sum.amountPaise, 0);
  const floatPaise = shift.openingFloatPaise ?? shift.openingFloat * 100;
  const totals = {
    floatPaise, cashSalesPaise: (sales._sum.total || 0) * 100, cashBills: sales._count,
    addedPaise: moved("cash_in"), takenPaise: moved("cash_out"), returnedPaise: moved("void", "refund"),
  };
  return { ...totals, expectedPaise: totals.floatPaise + totals.cashSalesPaise + totals.addedPaise + totals.takenPaise + totals.returnedPaise };
}

// Money that moves without a sale: cash put in or taken out, a voided bill, a refund.
// Amounts are signed, so what leaves is negative.
export function recordMove(tx, { gate, branchId, shift = null, kind, method = "cash", amountPaise, reason, orderId = null, approver = null, now = new Date() }) {
  return tx.tillAdjustment.create({ data: {
    tenantId: gate.tenantId, branchId, shiftId: shift?.id || null, orderId, date: todayIst(now), kind, method, amountPaise, reason,
    actorId: gate.staff.id, actorName: gate.staff.name, approverId: approver?.id || null, approverName: approver?.name || null, createdAt: now,
  } });
}
