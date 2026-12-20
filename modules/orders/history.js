import { prisma } from "@/lib/db";
import { text } from "@/modules/shared/errors";
import { istInstant } from "@/modules/shared/time";
import { isRewardLine } from "./reorder";

export const PAGE = 20;
const STATUS = { open: { in: ["placed", "paid", "preparing", "ready"] }, completed: "completed", cancelled: "cancelled" };

// What the guest asked for, cleaned. Anything that isn't a real choice counts as "all".
export function historyFilters(get) {
  const month = /^20\d{2}-(0[1-9]|1[0-2])$/.test(get("month") || "") ? get("month") : "";
  const kind = ["dinein", "pickup"].includes(get("kind")) ? get("kind") : "";
  const status = Object.hasOwn(STATUS, get("status") || "") ? get("status") : "";
  return { q: text(get("q"), 40), month, kind, status, cursor: readCursor(get("cursor")) };
}

// A place in the list: the moment and the id of the last order shown. Two orders from the
// same moment keep their order, and an order placed meanwhile doesn't move anything.
export const writeCursor = (order) => Buffer.from(`${order.createdAt.toISOString()}|${order.id}`).toString("base64url");

export function readCursor(value) {
  const [at, id] = Buffer.from(String(value || ""), "base64url").toString().split("|");
  const date = new Date(at);
  return id && !Number.isNaN(date.getTime()) ? { at: date, id } : null;
}

const nextMonth = (month) => {
  const [y, m] = month.split("-").map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
};

// "50%" has to find "50%", not everything that starts with 50.
const literal = (q) => ({ contains: q.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" });

export async function orderHistory({ tenantId, userId, filters = {}, take = PAGE }) {
  const { q, month, kind, status, cursor } = filters;
  const rows = await prisma.order.findMany({
    where: {
      tenantId, userId,
      ...(kind && { fulfilment: kind }),
      ...(status && { status: STATUS[status] }),
      ...(month && { createdAt: { gte: istInstant(`${month}-01`), lt: istInstant(`${nextMonth(month)}-01`) } }),
      AND: [
        q ? { OR: [{ orderNo: literal(q) }, { tableLabel: literal(q) }, { items: { some: { name: literal(q) } } }, { branch: { name: literal(q) } }] } : {},
        cursor ? { OR: [{ createdAt: { lt: cursor.at } }, { createdAt: cursor.at, id: { lt: cursor.id } }] } : {},
      ],
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: take + 1,
    include: { items: { orderBy: { id: "asc" } }, branch: { select: { name: true } } },
  });
  const page = rows.slice(0, take);
  const rated = await prisma.feedback.findMany({
    where: { tenantId, orderId: { in: page.map((o) => o.id) } }, select: { orderId: true, rating: true },
  });
  const ratings = Object.fromEntries(rated.map((f) => [f.orderId, f.rating]));
  return {
    orders: page.map((o) => ({
      id: o.id,
      orderNo: o.orderNo || o.id.slice(-6).toUpperCase(),
      placedAt: o.createdAt,
      place: o.tableLabel ? `Table ${o.tableLabel}` : o.source === "pos" ? "At the counter" : "Pickup",
      branch: o.branch?.name || "",
      totalPaise: o.totalPaise ?? o.total * 100,
      status: o.status,
      paid: o.paymentStatus === "paid",
      items: o.items.map((i) => ({ name: i.name, qty: i.qty })),
      canReorder: o.items.some((i) => !isRewardLine(i)),
      rating: ratings[o.id] ?? null,
    })),
    next: rows.length > take ? writeCursor(page.at(-1)) : null,
  };
}
