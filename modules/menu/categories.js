import { logActivity } from "@/modules/activity/service";
import { AppError, notFound } from "@/modules/shared/errors";
import { newToken } from "@/modules/shared/ids";
import { changeMenu } from "./change";
import { line, MAX, sameName } from "./rules";

const inOrder = [{ sort: "asc" }, { label: "asc" }];

// Readable and never taken, also for names that have no Latin letters.
export const newId = (name) => [String(name).normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48), newToken(6)].filter(Boolean).join("-");

const labelOf = (value) => {
  const label = line(value, MAX.category);
  if (!label) throw new AppError("Give the category a name.");
  return label;
};

// The category with this name, made when the café doesn't have it yet.
export async function categoryNamed(tx, tenantId, value) {
  const label = labelOf(value);
  const all = await tx.category.findMany({ where: { tenantId } });
  const found = all.find((c) => sameName(c.label) === sameName(label));
  if (found) return { category: found, made: false };
  const id = newId(label);
  const category = await tx.category.create({ data: { id, tenantId, key: id, label, sort: Math.max(-1, ...all.map((c) => c.sort)) + 1 } });
  return { category, made: true };
}

async function own(tx, gate, id) {
  const category = await tx.category.findFirst({ where: { id: String(id), tenantId: gate.tenantId } });
  if (!category) throw notFound("That category");
  return category;
}

export const addCategory = (gate, body) => changeMenu(gate.tenantId, async (tx) => {
  const { category, made } = await categoryNamed(tx, gate.tenantId, body.label);
  if (!made) throw new AppError(`You already have a category called ${category.label}.`, 409);
  await logActivity({ gate, tx, action: "menu.category", target: category.label, meta: { added: true } });
  return { id: category.id, label: category.label };
});

export const renameCategory = (gate, id, body) => changeMenu(gate.tenantId, async (tx) => {
  const category = await own(tx, gate, id);
  const label = labelOf(body.label);
  const twin = (await tx.category.findMany({ where: { tenantId: gate.tenantId, id: { not: category.id } }, select: { label: true } })).find((c) => sameName(c.label) === sameName(label));
  if (twin) throw new AppError(`You already have a category called ${twin.label}.`, 409);
  await tx.category.update({ where: { id: category.id }, data: { label } });
  await logActivity({ gate, tx, action: "menu.category", target: label, meta: { from: category.label } });
});

// The new order has to name exactly the categories there are now.
export const orderCategories = (gate, body) => changeMenu(gate.tenantId, async (tx) => {
  const now = (await tx.category.findMany({ where: { tenantId: gate.tenantId }, select: { id: true }, orderBy: inOrder })).map((c) => c.id);
  const wanted = Array.isArray(body.order) ? body.order.map(String) : [];
  if ([...wanted].sort().join() !== [...now].sort().join()) throw new AppError("The categories changed in the meantime. Check the list and try again.", 409);
  for (const [sort, id] of wanted.entries()) await tx.category.update({ where: { id }, data: { sort } });
  await logActivity({ gate, tx, action: "menu.category", target: "Order of the categories" });
});

export const removeCategory = (gate, id) => changeMenu(gate.tenantId, async (tx) => {
  const category = await own(tx, gate, id);
  const items = await tx.item.count({ where: { categoryId: category.id } });
  if (items) throw new AppError(`${category.label} still has ${items} item${items === 1 ? "" : "s"}. Move ${items === 1 ? "it" : "them"} to another category first.`, 409);
  await tx.category.delete({ where: { id: category.id } });
  await logActivity({ gate, tx, action: "menu.category", target: category.label, meta: { removed: true } });
});
