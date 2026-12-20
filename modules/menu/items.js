import { prisma } from "@/lib/db";
import { getTenantLLMConfig } from "@/lib/llm";
import { formatINR } from "@/lib/menu";
import { logActivity } from "@/modules/activity/service";
import { stale } from "@/modules/branches/rules";
import { AppError, notFound, wholeNumber } from "@/modules/shared/errors";
import { fingerprint } from "@/modules/shared/idempotency";
import { categoryNamed, newId } from "./categories";
import { changeMenu } from "./change";
import { cleanItem, isListed, itemForm, itemState, line, MAX, priceOf, refuse, sameName, stockAfter } from "./rules";

// The owner's side of the menu: finding, adding, changing and removing items.

const PAGE = 30;
// What the log calls a field that the database calls something else.
const CALLED = {
  categoryId: "category", img: "photo", desc: "description", kcal: "calories", live: "on the menu", type: "kind",
  stockQty: "stock", prepMins: "minutes to make", tags: "search words", aiTip: "tip",
};
const outletsOf = (db, tenantId) =>
  db.branch.findMany({ where: { tenantId, archived: false }, select: { id: true, name: true }, orderBy: [{ sort: "asc" }, { createdAt: "asc" }] });

export async function listItems(gate, find, now = new Date()) {
  const { tenantId } = gate;
  const [outlets, categories, sizes, tenant] = await Promise.all([
    outletsOf(prisma, tenantId),
    prisma.category.findMany({ where: { tenantId }, select: { id: true, label: true }, orderBy: [{ sort: "asc" }, { label: "asc" }] }),
    prisma.item.groupBy({ by: ["categoryId"], where: { tenantId }, _count: true }),
    prisma.tenant.findUnique({ where: { id: tenantId } }),
  ]);
  const outlet = outlets.find((o) => o.id === find.branchId);
  const here = outlet ? [outlet.id] : outlets.map((o) => o.id);
  const q = line(find.q, MAX.name);
  const gone = { branchId: { in: here }, listed: true, available: false, OR: [{ backAt: null }, { backAt: { gt: now } }] };
  // With an outlet chosen, "hidden" also means not sold there.
  const unlisted = outlet && { branchItems: { some: { branchId: outlet.id, listed: false } } };
  const shown = { live: true, ...(unlisted ? { NOT: unlisted } : {}) };
  const where = {
    tenantId,
    ...(q ? { name: { contains: q, mode: "insensitive" } } : {}),
    ...(find.category ? { categoryId: find.category } : {}),
    ...(find.veg === "yes" ? { veg: true } : find.veg === "no" ? { veg: false } : {}),
    ...(find.show === "live" ? shown : {}),
    ...(find.show === "out" ? { ...shown, OR: [{ type: "merch", stockQty: 0 }, { branchItems: { some: gone } }] } : {}),
    ...(find.show === "hidden" ? (unlisted ? { OR: [{ live: false }, unlisted] } : { live: false }) : {}),
  };
  const total = await prisma.item.count({ where });
  const pages = Math.max(1, Math.ceil(total / PAGE)), page = Math.min(pages, wholeNumber(find.page, { min: 1, fallback: 1 }));
  const rows = await prisma.item.findMany({
    where, skip: (page - 1) * PAGE, take: PAGE,
    orderBy: [{ category: { sort: "asc" } }, { category: { label: "asc" } }, { sort: "asc" }, { name: "asc" }, { id: "asc" }],
    select: {
      id: true, name: true, img: true, price: true, live: true, type: true, stockQty: true,
      category: { select: { label: true } }, branchItems: { where: { branchId: { in: here } } },
    },
  });
  const count = new Map(sizes.map((c) => [c.categoryId, c._count]));
  return {
    rows: rows.map((i) => ({
      id: i.id, name: i.name, img: i.img, category: i.category.label, price: (outlet && i.branchItems[0]?.priceOverride) ?? i.price,
      state: itemState(i, i.branchItems, Math.max(1, here.length), now),
    })),
    total, page, pages, outlets,
    categories: categories.map((c) => ({ ...c, items: count.get(c.id) || 0 })),
    ai: !!tenant?.aiCopyOn && !!(await getTenantLLMConfig(tenant)).key,
  };
}

async function own(db, gate, id) {
  const item = await db.item.findFirst({ where: { id: String(id), tenantId: gate.tenantId }, include: { category: true, branchItems: true } });
  if (!item) throw notFound("That item");
  return item;
}

// The version somebody is editing. Stock isn't part of it: every sale changes that.
const revOf = (item) => {
  const { stockQty, ...form } = itemForm(item);
  const places = item.branchItems.map((b) => [b.branchId, b.listed, b.priceOverride]).sort((a, b) => (a[0] < b[0] ? -1 : 1));
  return fingerprint([form, places]);
};

export async function getItem(gate, id) {
  const [item, outlets, orders] = await Promise.all([
    own(prisma, gate, id), outletsOf(prisma, gate.tenantId), prisma.orderItem.findFirst({ where: { itemId: String(id) }, select: { id: true } }),
  ]);
  return {
    id: item.id, rev: revOf(item), form: itemForm(item), ordered: !!orders,
    outlets: outlets.map((o) => {
      const row = item.branchItems.find((b) => b.branchId === o.id);
      return { ...o, listed: isListed(row), price: row?.priceOverride ?? "" };
    }),
  };
}

// The chosen category of this café, or a new one typed into the form.
async function pickCategory(tx, gate, body) {
  if (line(body.newCategory, MAX.category)) return (await categoryNamed(tx, gate.tenantId, body.newCategory)).category;
  const category = body.categoryId && (await tx.category.findFirst({ where: { id: String(body.categoryId), tenantId: gate.tenantId } }));
  if (!category) throw body.categoryId ? notFound("That category") : new AppError("Choose a category.");
  return category;
}

async function checkTwin(tx, gate, { name, categoryId }, category, id) {
  const others = await tx.item.findMany({ where: { tenantId: gate.tenantId, categoryId, ...(id ? { id: { not: id } } : {}) }, select: { name: true } });
  if (others.some((o) => sameName(o.name) === sameName(name))) throw new AppError(`${category.label} already has an item called ${name}.`, 409);
}

// Where the item is sold, and at what price. Who marked it sold out and when stays as it was.
async function savePlaces(tx, gate, item, places) {
  const outlets = new Map((await outletsOf(tx, gate.tenantId)).map((o) => [o.id, o]));
  const least = Math.min(...JSON.parse(item.sizes).map((s) => s.price)) - item.price;
  for (const p of Array.isArray(places) ? places : []) {
    const outlet = outlets.get(String(p?.id));
    if (!outlet) throw notFound("One of those outlets");
    const price = p.price === "" || p.price == null ? null : priceOf(p.price, `Enter the price at ${outlet.name} in whole rupees, or leave it empty.`);
    const special = price === item.price ? null : price, listed = p.listed !== false;
    if (special !== null && special + least < 1) refuse(`The price at ${outlet.name} is too low for the smallest size.`);
    const row = item.branchItems?.find((b) => b.branchId === outlet.id);
    const repriced = (row?.priceOverride ?? null) !== special, moved = isListed(row) !== listed;
    if (!repriced && !moved) continue;
    const data = { listed, priceOverride: special, priceOverridePaise: special === null ? null : special * 100 };
    await tx.branchItem.upsert({
      where: { branchId_itemId: { branchId: outlet.id, itemId: item.id } },
      update: { ...data, updatedAt: row?.updatedAt }, create: { branchId: outlet.id, itemId: item.id, ...data },
    });
    const entry = { gate, tx, branchId: outlet.id, target: item.name };
    if (repriced) await logActivity({ ...entry, action: "menu.price.override", meta: { from: formatINR(row?.priceOverride ?? item.price), to: formatINR(special ?? item.price) } });
    if (moved) await logActivity({ ...entry, action: "menu.listing", meta: { sold: listed } });
  }
}

export const createItem = (gate, body) => changeMenu(gate.tenantId, async (tx) => {
  const category = await pickCategory(tx, gate, body);
  const data = cleanItem(body, { category });
  await checkTwin(tx, gate, data, category);
  const last = await tx.item.aggregate({ where: { tenantId: gate.tenantId }, _max: { sort: true } });
  const item = await tx.item.create({
    data: { ...data, id: newId(data.name), tenantId: gate.tenantId, sort: (last._max.sort ?? -1) + 1, stockQty: data.type === "merch" ? stockAfter({ typed: body.stockQty }) : null },
  });
  await savePlaces(tx, gate, item, body.outlets);
  await logActivity({ gate, tx, action: "menu.item.create", target: item.name, meta: { pricePaise: item.pricePaise } });
  return { id: item.id };
});

export const updateItem = (gate, id, body) => changeMenu(gate.tenantId, async (tx) => {
  const was = await own(tx, gate, id);
  if (body.rev !== revOf(was)) throw stale();
  const before = itemForm(was), form = { ...before, ...body };
  const category = await pickCategory(tx, gate, form);
  const data = cleanItem(form, { category, was });
  if (sameName(data.name) !== sameName(was.name) || data.categoryId !== was.categoryId) await checkTwin(tx, gate, data, category, was.id);
  const counted = was.type === "merch" ? was.stockQty : null;
  const stockQty = data.type === "merch" ? stockAfter({ typed: form.stockQty, seen: body.stockSeen, now: counted }) : null;
  const item = await tx.item.update({ where: { id: was.id }, data: { ...data, stockQty } });
  await savePlaces(tx, gate, { ...item, branchItems: was.branchItems }, body.outlets);

  const after = itemForm(item);
  const changed = Object.keys(after).filter((k) => JSON.stringify(after[k]) !== JSON.stringify(before[k])).map((k) => CALLED[k] || k);
  if (changed.length) {
    await logActivity({ gate, tx, action: "menu.item.update", target: item.name, meta: { changed, ...(was.price === item.price ? {} : { from: formatINR(was.price), to: formatINR(item.price) }) } });
  }
  return { id: item.id };
});

export const removeItem = (gate, id) => changeMenu(gate.tenantId, async (tx) => {
  const item = await own(tx, gate, id);
  if (await tx.orderItem.findFirst({ where: { itemId: item.id }, select: { id: true } })) {
    throw new AppError("This item is in past orders, so it has to stay in your records. Take it off the menu instead.", 409);
  }
  const reward = await tx.reward.findFirst({ where: { tenantId: gate.tenantId, itemId: item.id, active: true }, select: { title: true } });
  if (reward) throw new AppError(`Guests can get this item with the reward “${reward.title}”. Change that reward first.`, 409);
  await tx.item.delete({ where: { id: item.id } });
  await logActivity({ gate, tx, action: "menu.item.delete", target: item.name });
});
