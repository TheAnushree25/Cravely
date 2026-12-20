import { prisma } from "@/lib/db";
import { imageFor } from "@/lib/foodImages";
import { logActivity } from "@/modules/activity/service";
import { AppError, notFound } from "@/modules/shared/errors";
import { fingerprint } from "@/modules/shared/idempotency";
import { parseList } from "@/modules/shared/json";
import { categoryNamed, newId } from "./categories";
import { changeMenu } from "./change";
import { dishKey, looksVeg, readMenuRows } from "./rows";
import { dietOf, sugarOf } from "./rules";

export { readMenuRows };

const OPEN_FOR = 30 * 60_000;

// What the café already sells, by category and name.
async function dishesOf(db, tenantId) {
  const items = await db.item.findMany({
    where: { tenantId },
    select: {
      id: true, name: true, price: true, sizes: true, type: true, veg: true, kcal: true, caffeine: true, protein: true, sugar: true,
      ingredients: true, diet: true, category: { select: { label: true } },
    },
  });
  return new Map(items.map((i) => [dishKey(i.category.label, i.name), i]));
}

// The columns of an item after one row of a file. An existing item only takes over what the
// row really says, and its sizes move along with its price.
function columnsFor(row, label, was) {
  const taken = Object.fromEntries(["desc", "veg", "img", "kcal", "caffeine", "protein", "sugar"].filter((k) => row[k] !== undefined).map((k) => [k, row[k]]));
  const sizes = was ? parseList(was.sizes).map((s) => ({ ...s, price: Math.max(1, Number(s.price) + row.price - was.price) })) : [];
  const item = was || { desc: "", veg: looksVeg(row), img: imageFor(row.name, label), type: "food", kcal: 0, caffeine: 0, protein: 0, sugar: 0, ingredients: "[]", diet: "[]" };
  const facts = { ...item, sugar: sugarOf(item), ...taken, ingredients: parseList(item.ingredients), diet: parseList(item.diet) };
  return {
    ...(was ? taken : { desc: item.desc, veg: item.veg, img: item.img, ...taken }),
    price: row.price, pricePaise: row.price * 100, diet: JSON.stringify(dietOf(facts, label)),
    sizes: JSON.stringify(sizes.length ? sizes : [{ name: "Regular", price: row.price }]),
  };
}

// Puts rows from readMenuRows on a café's menu, inside the caller's transaction. An item with
// the same name in the same category is updated. New items are sold at `branchIds` only; an
// empty list means every outlet.
export async function insertMenuRows(tx, { tenantId, branchIds, rows }) {
  const [known, last, outlets] = await Promise.all([
    dishesOf(tx, tenantId),
    tx.item.aggregate({ where: { tenantId }, _max: { sort: true } }),
    tx.branch.findMany({ where: { tenantId, archived: false }, select: { id: true } }),
  ]);
  const categories = new Map(), fresh = [];
  let sort = (last._max.sort ?? -1) + 1, updated = 0;
  for (const row of rows) {
    if (!categories.has(row.category)) categories.set(row.category, (await categoryNamed(tx, tenantId, row.category)).category);
    const category = categories.get(row.category), was = known.get(dishKey(category.label, row.name));
    const data = columnsFor(row, category.label, was);
    if (was) { await tx.item.update({ where: { id: was.id }, data }); updated++; }
    else fresh.push({ id: newId(row.name), tenantId, categoryId: category.id, name: row.name, sort: sort++, ...data });
  }
  if (fresh.length) await tx.item.createMany({ data: fresh });
  const without = branchIds.length ? outlets.filter((o) => !branchIds.includes(o.id)) : [];
  const closed = without.flatMap((o) => fresh.map((i) => ({ branchId: o.id, itemId: i.id, listed: false })));
  if (closed.length) await tx.branchItem.createMany({ data: closed });
  return { created: fresh.length, updated };
}

async function checkOutlets(db, gate, ids) {
  const asked = [...new Set((Array.isArray(ids) ? ids : []).map(String))];
  const found = await db.branch.count({ where: { tenantId: gate.tenantId, archived: false, id: { in: asked } } });
  if (found !== asked.length) throw notFound("One of those outlets");
  return asked;
}

const decide = (rows, known, again) => rows.map((r) => ({ ...r, what: !known.has(dishKey(r.category, r.name)) ? "add" : again === "skip" ? "skip" : "update" }));

// Reads the file and shows what it would do. The rows wait on the server for half an hour, so
// what gets imported is exactly what was checked.
export async function createPreview(gate, body) {
  const branchIds = await checkOutlets(prisma, gate, body.branchIds);
  const again = body.again === "skip" ? "skip" : "update";
  const { rows, problems } = readMenuRows(body.csv, body.mapping);
  if (problems[0]?.row === 0) throw new AppError(problems[0].text);
  const decided = decide(rows, await dishesOf(prisma, gate.tenantId), again);
  const mine = { tenantId: gate.tenantId, actorId: gate.staff.id };
  const [, preview] = await prisma.$transaction([
    prisma.importPreview.deleteMany({ where: { ...mine, consumedAt: null } }),
    prisma.importPreview.create({
      data: {
        ...mine, digest: fingerprint([body.csv, body.mapping ?? null]), mapping: JSON.stringify({ branchIds, again, problems: problems.length }),
        payload: JSON.stringify(rows), expiresAt: new Date(Date.now() + OPEN_FOR),
      },
    }),
  ]);
  const count = (what) => decided.filter((r) => r.what === what).length;
  return {
    id: preview.id, problems, add: count("add"), update: count("update"), skip: count("skip"),
    rows: decided.map(({ row, name, category, price, veg, what, desc }) => ({ row, name, category, price, what, veg: veg ?? (what === "add" ? looksVeg({ name, desc }) : null) })),
  };
}

// All of it or nothing. Asked twice, the second answer is the first one again.
export const commitPreview = (gate, body) => changeMenu(gate.tenantId, async (tx) => {
  const preview = await tx.importPreview.findFirst({ where: { id: String(body.id), tenantId: gate.tenantId, actorId: gate.staff.id } });
  if (!preview) throw new AppError("A newer import took the place of this one. Go back and check the list again.", 404);
  if (preview.consumedAt) return JSON.parse(preview.outcome);
  if (preview.expiresAt < new Date()) throw new AppError("This check is older than 30 minutes. Go back and check the list again.", 409);

  const { branchIds, again, problems } = JSON.parse(preview.mapping);
  await checkOutlets(tx, gate, branchIds);
  const rows = decide(JSON.parse(preview.payload), await dishesOf(tx, gate.tenantId), again);
  const wanted = rows.filter((r) => r.what !== "skip");
  if (!wanted.length) throw new AppError("There is nothing to import from this file.", 409);
  const outcome = { ...(await insertMenuRows(tx, { tenantId: gate.tenantId, branchIds, rows: wanted })), skipped: rows.length - wanted.length, problems };
  await tx.importPreview.update({ where: { id: preview.id }, data: { consumedAt: new Date(), outcome: JSON.stringify(outcome) } });
  const { created, updated, skipped } = outcome;
  const meta = Object.fromEntries(Object.entries({ created, updated, skipped, rowsLeftOut: problems }).filter(([, n]) => n));
  await logActivity({ gate, tx, action: "menu.import", target: `${wanted.length} item${wanted.length === 1 ? "" : "s"}`, meta });
  return outcome;
});
