import { prisma } from "@/lib/db";
import { can } from "@/modules/access/rules";
import { logActivity } from "@/modules/activity/service";
import { currentWindow, openWindow } from "@/modules/branches/rules";
import { AppError, notFound } from "@/modules/shared/errors";
import { bumpRev } from "@/modules/shared/live";
import { addDays, addMinutes, dayRange, istInstant, stamp, todayIst } from "@/modules/shared/time";
import { BACK, isSoldOut, outOfStock } from "./rules";

// What is sold out at an outlet, who said so, and when it comes back.

// Presets as an instant, or null for "until somebody turns it back on". A café that closes at
// 1 am is still on yesterday's day at half past midnight.
export function backTime(preset, hours, now = new Date()) {
  if (preset === "1h") return addMinutes(now, 60);
  if (preset === "2h") return addMinutes(now, 120);
  const open = currentWindow(hours, now);
  const day = open?.dateStr || todayIst(now);
  if (preset === "today") {
    const today = open || openWindow(hours, day);
    return today && today.to > now ? today.to : dayRange(day).to;
  }
  if (preset === "tomorrow") {
    for (let i = 1; i <= 7; i++) { const next = openWindow(hours, addDays(day, i)); if (next) return next.from; }
    return istInstant(addDays(day, 1), 8 * 60);
  }
  return null;
}

async function outletOf(db, gate, branchId) {
  const mine = gate.branchIds === null ? {} : { id: { in: gate.branchIds } };
  const branch = await db.branch.findFirst({
    where: { tenantId: gate.tenantId, archived: false, AND: [mine, branchId ? { id: String(branchId) } : {}] },
    orderBy: [{ sort: "asc" }, { createdAt: "asc" }],
  });
  if (!branch) throw notFound(branchId ? "That outlet" : "An outlet you work at");
  return branch;
}

const brings = (gate) => can(gate.staff.role, "menu.availability");
// Whoever marked an item sold out may still say for how long. Ending it early takes a manager.
const mayTime = (gate, row) => brings(gate) || row?.updatedBy === gate.staff.id;

const view = (gate, item, row, names, now) => {
  const soldOut = isSoldOut(row, now);
  return {
    id: item.id, name: item.name, img: item.img, category: item.category.label, noStock: outOfStock(item),
    soldOut, backAt: soldOut ? row.backAt : null, seen: row?.updatedAt || null,
    by: row?.updatedBy ? names.get(row.updatedBy) || "Someone who left" : null, at: row?.updatedBy ? row.updatedAt : null,
    mayTime: soldOut && mayTime(gate, row),
  };
};

async function namesOf(db, gate, ids) {
  const people = await db.user.findMany({ where: { tenantId: gate.tenantId, id: { in: [...new Set(ids)] } }, select: { id: true, name: true, email: true } });
  return new Map(people.map((p) => [p.id, p.name || p.email]));
}

// Everything guests could order at one outlet, sold out or not.
export async function availabilityBoard(gate, branchId, now = new Date()) {
  const branch = await outletOf(prisma, gate, branchId);
  const items = await prisma.item.findMany({
    where: { tenantId: gate.tenantId, live: true, branchItems: { none: { branchId: branch.id, listed: false } } },
    select: { id: true, name: true, img: true, type: true, stockQty: true, category: { select: { label: true } }, branchItems: { where: { branchId: branch.id } } },
    orderBy: [{ category: { sort: "asc" } }, { category: { label: "asc" } }, { sort: "asc" }, { name: "asc" }],
  });
  const names = await namesOf(prisma, gate, items.map((i) => i.branchItems[0]?.updatedBy).filter(Boolean));
  return { branch: { id: branch.id, name: branch.name }, items: items.map((i) => view(gate, i, i.branchItems[0], names, now)) };
}

// Marks one item sold out (everybody), changes for how long with `back`, or brings it back
// (managers). `seen` is the state the person was looking at, so nobody undoes a change they
// haven't seen. Saying "sold out" a second time changes nothing.
export async function setAvailability(gate, { branchId, itemId, soldOut, back, seen }, now = new Date()) {
  if (typeof soldOut !== "boolean" || (back !== undefined && !BACK.some(([id]) => id === back))) throw new AppError("Choose sold out or back on sale.");
  return prisma.$transaction(async (tx) => {
    const branch = await outletOf(tx, gate, branchId);
    await bumpRev(tx, branch.id); // also the lock: changes at one outlet come one after the other
    const item = await tx.item.findFirst({
      where: { id: String(itemId), tenantId: gate.tenantId, live: true, branchItems: { none: { branchId: branch.id, listed: false } } },
      include: { category: true },
    });
    if (!item) throw notFound("That item");
    const key = { branchId_itemId: { branchId: branch.id, itemId: item.id } };
    const was = await tx.branchItem.findUnique({ where: key });
    const wasOut = isSoldOut(was, now);

    if (!soldOut && !brings(gate)) throw new AppError("Only a manager or the owner can bring an item back.", 403);
    const backAt = soldOut ? backTime(back, branch.hours, now) : null;
    const same = soldOut ? wasOut && (!back || (back === "hold" && !was.backAt)) : !wasOut;
    if (same) return view(gate, item, was, await namesOf(tx, gate, [was?.updatedBy].filter(Boolean)), now);
    if (soldOut && wasOut && !mayTime(gate, was)) throw new AppError("This is already sold out. Only a manager or the owner can change for how long.", 403);
    if (wasOut && new Date(seen || 0).getTime() !== was.updatedAt.getTime()) throw new AppError("Somebody changed this a moment ago. Check it and try again.", 409);

    const data = { available: !soldOut, backAt, updatedBy: gate.staff.id };
    const row = await tx.branchItem.upsert({ where: key, update: data, create: { branchId: branch.id, itemId: item.id, ...data } });
    await logActivity({ gate, tx, branchId: branch.id, action: "menu.availability", target: item.name, meta: { available: !soldOut, ...(backAt ? { note: `until ${stamp(backAt)}` } : {}) } });
    return view(gate, item, row, new Map([[gate.staff.id, gate.staff.name]]), now);
  }, { timeout: 15_000 });
}

// Brings back what was sold out until now. Each row only changes while it still has the return
// time we read, so a newer "sold out" is never undone by a late run.
export async function sweepAvailability({ db = prisma, now = new Date() } = {}) {
  const due = await db.branchItem.findMany({
    where: { available: false, backAt: { lte: now } }, orderBy: { backAt: "asc" }, take: 500,
    select: { branchId: true, itemId: true, backAt: true, item: { select: { name: true } }, branch: { select: { tenantId: true } } },
  });
  let count = 0;
  for (const branchId of new Set(due.map((r) => r.branchId))) {
    count += await db.$transaction(async (tx) => {
      await bumpRev(tx, branchId);
      const back = [];
      for (const r of due.filter((d) => d.branchId === branchId)) {
        const done = await tx.branchItem.updateMany({ where: { branchId, itemId: r.itemId, available: false, backAt: r.backAt }, data: { available: true, backAt: null, updatedBy: null } });
        if (done.count) back.push(r);
      }
      for (const r of back) {
        await logActivity({ gate: { tenantId: r.branch.tenantId }, tx, branchId, action: "menu.availability", target: r.item.name, meta: { available: true } });
      }
      return back.length;
    }, { timeout: 15_000 });
  }
  return count ? `${count} item${count === 1 ? "" : "s"} back on sale` : undefined;
}
