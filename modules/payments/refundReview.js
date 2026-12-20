import { prisma } from "@/lib/db";
import { branchWhere } from "@/modules/access/guard";
import { logActivity } from "@/modules/activity/service";
import { openShiftFor, recordMove } from "@/modules/pos/drawer";
import { AppError, notFound, text, wholeNumber } from "@/modules/shared/errors";
import { bumpRev } from "@/modules/shared/live";

const OPEN = ["due", "under_review"];
const buyer = { user: { select: { name: true, phone: true } } };

const orderRow = (o) => ({
  kind: "order", id: o.id, orderId: o.id, orderNo: o.orderNo || o.invoiceNo, guest: o.user?.name || "Guest", phone: o.user?.phone || "",
  amountPaise: o.totalPaise ?? o.total * 100, why: "The order was cancelled", state: o.refundState, paidBy: o.paymentMethod || o.payment,
  paymentId: o.razorpayPaymentId || "", reference: o.refundRef || "", since: o.cancelledAt || o.createdAt, version: o.version,
});

const strayRow = (p) => ({
  ...orderRow(p.order), kind: "payment", id: p.id, amountPaise: p.amountPaise, state: "due", paidBy: "online", paymentId: p.providerPaymentId || "", since: p.capturedAt || p.updatedAt,
  why: p.order.razorpayPaymentId && p.order.razorpayPaymentId !== p.providerPaymentId ? "The guest paid twice"
    : p.amountPaise !== (p.order.totalPaise ?? p.order.total * 100) ? "The amount was wrong"
    : p.order.status === "cancelled" ? "Paid after the order was cancelled" : "The guest paid twice",
});

// Money guests should get back: cancelled orders that were paid for, and payments that came
// too late, twice or with the wrong amount. The oldest first.
export async function refundList(gate, branchId = null) {
  const scope = { tenantId: gate.tenantId, ...branchWhere(gate, branchId) };
  const [orders, strays] = await Promise.all([
    prisma.order.findMany({ where: { ...scope, refundState: { in: OPEN } }, include: buyer, orderBy: { cancelledAt: "asc" }, take: 100 }),
    prisma.paymentAttempt.findMany({ where: { status: "refund_due", order: scope }, include: { order: { include: buyer } }, orderBy: { capturedAt: "asc" }, take: 100 }),
  ]);
  return [...orders.map(orderRow), ...strays.map(strayRow)].sort((a, b) => new Date(a.since) - new Date(b.since));
}

// Marks a refund as being looked into, or as paid back. This never moves money by itself:
// it records what somebody did at the till, on the card machine or with the gateway.
export async function recordRefund(gate, { kind, id, state, method, amount, reference, note, expectedVersion }) {
  const scope = { tenantId: gate.tenantId, ...branchWhere(gate) };
  const stray = kind === "payment" ? await prisma.paymentAttempt.findFirst({ where: { id: String(id), order: scope }, include: { order: true } }) : null;
  const order = stray?.order || (kind === "order" ? await prisma.order.findFirst({ where: { id: String(id), ...scope } }) : null);
  if (!order) throw notFound("That refund");
  const ref = text(reference, 80), why = text(note, 160);

  return prisma.$transaction(async (tx) => {
    if (order.branchId) await bumpRev(tx, order.branchId);
    const change = async (data) => {
      const won = stray
        ? await tx.paymentAttempt.updateMany({ where: { id: stray.id, status: "refund_due" }, data: data.state === "done" ? { status: "refunded" } : {} })
        : await tx.order.updateMany({ where: { id: order.id, refundState: { in: OPEN }, ...(expectedVersion ? { version: expectedVersion } : {}) }, data: { ...data.order, version: { increment: 1 } } });
      if (!won.count) throw new AppError("Somebody already took care of this refund. Reload to see it.", 409);
    };
    const target = order.orderNo || order.invoiceNo || order.id;

    if (state === "under_review") {
      if (stray) throw new AppError("Pay this one back, or leave it on the list.");
      await change({ order: { refundState: "under_review", ...(ref ? { refundRef: ref } : {}) } });
      await logActivity({ tx, gate, branchId: order.branchId, action: "order.refund", target, meta: { state, ...(why ? { note: why } : {}) } });
      return { state };
    }
    if (state !== "done") throw new AppError("Choose what happened with this refund.");
    if (!["cash", "upi", "card", "online"].includes(method)) throw new AppError("Choose how the money went back.");
    const most = Math.round((stray?.amountPaise ?? order.totalPaise ?? order.total * 100) / 100);
    const rupees = wholeNumber(amount, { min: 1, max: most });
    if (rupees === null) throw new AppError(`The guest paid ₹${most.toLocaleString("en-IN")}. Enter that or less, in whole rupees.`);
    if (method !== "cash" && !ref) throw new AppError("Write down the reference number of the refund.");
    const shift = method === "cash" && order.branchId ? await openShiftFor(tx, order.branchId) : null;
    if (method === "cash" && !shift && (await tx.tenant.findUnique({ where: { id: gate.tenantId }, select: { posEnabled: true } })).posEnabled) {
      throw new AppError("Open the till before taking cash out of it.", 409, { code: "SHIFT_CLOSED" });
    }
    await change({ state: "done", order: { refundState: "done", refundRef: ref || "Cash", refundAmount: rupees, refundAt: new Date() } });
    if (order.branchId) await recordMove(tx, { gate, branchId: order.branchId, shift, orderId: order.id, kind: "refund", method, amountPaise: -rupees * 100, reason: ref ? `Refund ${ref}` : "Refund in cash" });
    await logActivity({ tx, gate, branchId: order.branchId, action: "order.refund", target, meta: { state, amount: rupees, method, ...(ref ? { reference: ref } : {}) } });
    return { state };
  }, { timeout: 15_000 });
}
