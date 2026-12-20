import { prisma } from "@/lib/db";
import { branchWhere } from "@/modules/access/guard";
import { can } from "@/modules/access/rules";
import { maskPhone } from "@/modules/customers/tiers";
import { notFound, text } from "@/modules/shared/errors";
import { dayRange, isDateStr } from "@/modules/shared/time";
import { receiptView } from "./receipt";

const PAGE = 30;

export const VIEWS = {
  all: {},
  open: { status: { in: ["placed", "preparing", "ready"] } },
  done: { status: "completed" },
  unpaid: { paymentStatus: "pending", status: { not: "cancelled" } },
  cancelled: { status: "cancelled" },
};

const withRow = { user: { select: { name: true, role: true, phone: true } }, branch: { select: { id: true, name: true } }, items: { select: { name: true, qty: true } } };

// A walk-in bill belongs to the person at the till, so their name is never shown as the guest.
const guestOf = (o) => (o.user?.role === "customer" && o.userId !== o.staffId ? o.user : null);

const row = (o) => ({
  id: o.id, no: o.orderNo || o.invoiceNo || o.id.slice(-6).toUpperCase(), invoiceNo: o.invoiceNo || "", at: o.createdAt, guest: guestOf(o)?.name || "",
  place: o.tableLabel ? `Table ${o.tableLabel}` : o.source === "pos" ? "Counter" : "Pickup", outlet: o.branch?.name || "", branchId: o.branchId,
  items: o.items.map((i) => `${i.qty} × ${i.name}`).join(", "), total: o.total, status: o.status, paid: o.paymentStatus === "paid", voided: !!o.voidedAt,
  payment: o.payment, method: o.paymentMethod || "", source: o.source, refundState: o.refundState || "", version: o.version,
});

function found(q) {
  const words = text(q, 60);
  if (!words) return {};
  const digits = words.replace(/\D/g, "");
  const has = { contains: words, mode: "insensitive" };
  return { OR: [{ orderNo: has }, { invoiceNo: has }, { tableLabel: { equals: words.replace(/^table\s+/i, ""), mode: "insensitive" } }, { user: { role: "customer", name: has } }, ...(digits.length >= 4 ? [{ user: { role: "customer", phone: { contains: digits } } }] : [])] };
}

export async function listOrders(gate, { branchId, view, q, from, to, cursor }) {
  const days = [isDateStr(from) ? { gte: dayRange(from).from } : null, isDateStr(to) ? { lt: dayRange(to).to } : null].filter(Boolean);
  const orders = await prisma.order.findMany({
    where: {
      tenantId: gate.tenantId, ...branchWhere(gate, branchId || null), ...(Object.hasOwn(VIEWS, view) ? VIEWS[view] : {}), ...found(q),
      ...(days.length ? { createdAt: Object.assign({}, ...days) } : {}),
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: PAGE + 1, include: withRow,
    ...(cursor ? { cursor: { id: String(cursor) }, skip: 1 } : {}),
  });
  return { orders: orders.slice(0, PAGE).map(row), next: orders.length > PAGE ? orders[PAGE - 1].id : null };
}

const STEP = { placed: "Ordered", paid: "Paid", preparing: "Started in the kitchen", ready: "Ready", completed: "Handed over", cancelled: "Cancelled", voided: "Voided", refund_due: "Money to give back", eta: "New estimate" };

// Everything about one order, for the side panel.
export async function orderDetail(gate, id) {
  const [order, cafe] = await Promise.all([
    prisma.order.findFirst({ where: { id: String(id), tenantId: gate.tenantId, ...branchWhere(gate) }, include: { user: withRow.user, branch: true, items: true } }),
    prisma.tenant.findUnique({ where: { id: gate.tenantId } }),
  ]);
  if (!order) throw notFound("That order");
  const [events, moves] = await Promise.all([
    prisma.orderEvent.findMany({ where: { orderId: order.id }, orderBy: { version: "asc" }, select: { type: true, createdAt: true, actorId: true } }),
    prisma.tillAdjustment.findMany({ where: { orderId: order.id }, orderBy: { createdAt: "asc" } }),
  ]);
  const ids = [...new Set([...events.map((e) => e.actorId), order.approvedBy, order.staffId].filter(Boolean))];
  const people = ids.length ? await prisma.user.findMany({ where: { id: { in: ids }, role: { not: "customer" } }, select: { id: true, name: true, email: true } }) : [];
  const who = (personId) => { const p = people.find((x) => x.id === personId); return p ? p.name || p.email : ""; };
  const guest = guestOf(order);
  const bill = receiptView(order, cafe);
  return {
    ...row(order),
    phone: guest?.phone ? (can(gate.staff.role, "customers.view") ? guest.phone : maskPhone(guest.phone)) : "",
    lines: bill.lines, rows: bill.rows, totalPaise: bill.totalPaise, paidWith: bill.payment, note: order.kitchenNote || "", etaHighAt: order.etaHighAt,
    cancelReason: order.voidReason || order.cancelReason || "", soldBy: who(order.staffId), approvedBy: who(order.approvedBy),
    refund: order.refundState ? { state: order.refundState, reference: order.refundRef || "", amount: order.refundAmount || 0, at: order.refundAt } : null,
    steps: (events.length ? events : [{ type: "placed", createdAt: order.createdAt }]).map((e) => ({ what: STEP[e.type] || e.type, at: e.createdAt, by: who(e.actorId) })),
    moves: moves.map((m) => ({ id: m.id, kind: m.kind, method: m.method, amountPaise: Math.abs(m.amountPaise), reason: m.reason, by: m.actorName, approvedBy: m.approverName || "", at: m.createdAt })),
  };
}
