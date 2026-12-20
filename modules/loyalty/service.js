import { prisma } from "@/lib/db";
import { parseTiers } from "@/lib/loyalty";
import { logActivity } from "@/modules/activity/service";
import { AppError, notFound, wholeNumber } from "@/modules/shared/errors";
import { cleanRate, cleanReward, cleanTiers } from "./rules";

export async function loyaltySettings(gate) {
  const { tenantId } = gate;
  const [cafe, rewards, items] = await Promise.all([
    prisma.tenant.findUnique({ where: { id: tenantId }, select: { settingsRev: true, loyaltyEarnRate: true, tiers: true } }),
    prisma.reward.findMany({ where: { tenantId }, orderBy: [{ active: "desc" }, { cost: "asc" }, { id: "asc" }] }),
    prisma.item.findMany({ where: { tenantId, live: true }, select: { id: true, name: true, img: true }, orderBy: { name: "asc" } }),
  ]);
  const menu = new Map(items.map((i) => [i.id, i]));
  return {
    rev: cafe.settingsRev, earnRate: cafe.loyaltyEarnRate, tiers: parseTiers(cafe.tiers),
    rewards: rewards.map((r) => ({
      id: r.id, title: r.title, type: r.type, cost: r.cost, amount: r.amount, itemId: r.itemId || "", itemName: r.itemName || "", active: r.active,
      img: menu.get(r.itemId)?.img || "", gone: r.type === "freeItem" && !menu.has(r.itemId),
    })),
    items: items.map(({ id, name }) => ({ id, name })),
  };
}

// Points, tiers and rewards are decided together, so they share the café's settings revision:
// a change made from an old screen is refused.
const changing = (gate, rev, work) => prisma.$transaction(async (tx) => {
  const won = await tx.tenant.updateMany({ where: { id: gate.tenantId, settingsRev: wholeNumber(rev, { fallback: -1 }) }, data: { settingsRev: { increment: 1 } } });
  if (!won.count) throw new AppError("The settings were just changed somewhere else. Refresh to see the latest, then try again.", 409);
  return work(tx);
});

export async function saveLoyalty(gate, body) {
  const loyaltyEarnRate = cleanRate(body.earnRate), tiers = cleanTiers(body.tiers);
  await changing(gate, body.rev, async (tx) => {
    await tx.tenant.update({ where: { id: gate.tenantId }, data: { loyaltyEarnRate, tiers: JSON.stringify(tiers) } });
    await logActivity({ gate, tx, action: "loyalty.update", target: "Points and tiers", meta: { "points for ₹100": loyaltyEarnRate, tiers: tiers.map((t) => `${t.name} ${t.min}`) } });
  });
  return loyaltySettings(gate);
}

// A free item has to be one of the café's own and still on the menu. A reward whose item is
// gone can always be switched off.
export async function saveReward(gate, id, body) {
  const { title, ...reward } = cleanReward(body), free = reward.type === "freeItem", { tenantId } = gate;
  await changing(gate, body.rev, async (tx) => {
    const item = free ? await tx.item.findFirst({ where: { id: String(body.itemId || ""), tenantId, live: true }, select: { id: true, name: true } }) : null;
    if (free && !item && (reward.active || !id)) throw new AppError("Choose an item that is on your menu.");
    const data = {
      ...reward, ...(free ? item && { itemId: item.id, itemName: item.name } : { itemId: null, itemName: null }),
      title: title || (free ? `Free ${item?.name || "item"}` : `₹${reward.amount} off`),
    };
    if (!id) await tx.reward.create({ data: { ...data, tenantId } });
    else if (!(await tx.reward.updateMany({ where: { id: String(id), tenantId }, data })).count) throw notFound("That reward");
    await logActivity({ gate, tx, action: "loyalty.update", target: data.title, meta: { state: reward.active ? "On" : "Off", points: reward.cost } });
  });
  return loyaltySettings(gate);
}

export async function removeReward(gate, id, rev) {
  await changing(gate, rev, async (tx) => {
    const reward = await tx.reward.findFirst({ where: { id: String(id), tenantId: gate.tenantId } });
    if (!reward) throw notFound("That reward");
    await tx.reward.delete({ where: { id: reward.id } });
    await logActivity({ gate, tx, action: "loyalty.update", target: reward.title, meta: { state: "Removed" } });
  });
  return loyaltySettings(gate);
}
