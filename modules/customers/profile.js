import { prisma } from "@/lib/db";
import { AppError, text, wholeNumber } from "@/modules/shared/errors";
import { parseTiers, tierFor } from "@/lib/loyalty";
import { branchCatalogue } from "@/modules/menu/catalogue";
import { realEmail } from "./tiers";

const NAME_MAX = 80;

// What a guest may change about themself: the name, and whether the café may write to them
// on WhatsApp. Email, phone, points and role are the café's to change, so they are ignored.
export function profileChanges(body) {
  const changes = {};
  if (body.name !== undefined) {
    const name = text(body.name, 1000).replace(/\s+/g, " ");
    if (!name) throw new AppError("Enter your name.");
    if (name.length > NAME_MAX) throw new AppError(`Keep your name under ${NAME_MAX} characters.`);
    changes.name = name;
  }
  if (body.waOptIn !== undefined) {
    if (typeof body.waOptIn !== "boolean") throw new AppError("Choose yes or no for WhatsApp messages.");
    changes.waOptIn = body.waOptIn;
  }
  if (!Object.keys(changes).length) throw new AppError("There is nothing to save.");
  return changes;
}

export const publicProfile = (u) => ({
  id: u.id, name: u.name || "", email: realEmail(u.email), phone: u.phone, points: u.points, role: u.role, waOptIn: u.waOptIn, profileRev: u.profileRev,
});

export const tierOf = (points, tenant) => tierFor(points, parseTiers(tenant.tiers));

const FIELDS = { id: true, name: true, email: true, phone: true, points: true, role: true, waOptIn: true, profileRev: true };

export async function saveProfile({ tenantId, userId, body }) {
  const changes = profileChanges(body);
  const rev = wholeNumber(body.profileRev);
  if (rev === null) throw new AppError("Reload the page and try again.");
  const saved = await prisma.user.updateMany({ where: { id: userId, tenantId, profileRev: rev }, data: { ...changes, profileRev: { increment: 1 } } });
  const now = publicProfile(await prisma.user.findFirstOrThrow({ where: { id: userId, tenantId }, select: FIELDS }));
  if (!saved.count) throw new AppError("Your details were changed on another device. Check them and save again.", 409, { profile: now });
  return now;
}

// What the points are worth: the balance, the next level, and every reward with whether it
// can be used now. Without a guest, the same list as an explanation.
export async function rewardsView({ tenant, branch, diner }) {
  const rewards = await prisma.reward.findMany({ where: { tenantId: tenant.id, active: true }, orderBy: [{ cost: "asc" }, { id: "asc" }] });
  const free = rewards.some((r) => r.type !== "discount") ? await branchCatalogue({ tenantId: tenant.id, branchId: branch.id }) : [];
  const here = new Set(free.filter((i) => i.available).map((i) => i.id));
  const points = diner ? diner.points : null;
  return {
    points,
    tier: diner ? tierOf(points, tenant) : null,
    earnRate: tenant.loyaltyEarnRate ?? 10,
    rewards: rewards.map((r) => ({
      id: r.id, title: r.title, cost: r.cost,
      gives: r.type === "discount" ? `₹${r.amount.toLocaleString("en-IN")} off your order` : `Free ${r.itemName || "item"}`,
      toGo: points === null ? null : Math.max(0, r.cost - points),
      soldOut: r.type !== "discount" && !here.has(r.itemId), // a free item can only be given where it is sold
    })),
  };
}
