import { prisma } from "@/lib/db";
import { getTenantLLMConfig } from "@/lib/llm";
import { parseTiers } from "@/lib/loyalty";
import { waMode } from "@/lib/whatsapp-delivery.mjs";
import { logActivity } from "@/modules/activity/service";
import { AppError, text, wholeNumber } from "@/modules/shared/errors";
import { withLock } from "@/modules/shared/live";
import { audience, cafeName } from "./audience";
import { cleanTemplate, groupsOf, personalize, plainReason, uses } from "./rules";

const PAGE = 20;
export const peopleWord = (n) => `${n.toLocaleString("en-IN")} ${n === 1 ? "person" : "people"}`;

// Who can be written to, with a few real guests per group for the preview.
export async function composePage(gate) {
  const { tenantId } = gate;
  const [cafe, guests, people] = await Promise.all([
    prisma.tenant.findUnique({ where: { id: tenantId } }),
    prisma.user.count({ where: { tenantId, role: "customer" } }),
    audience(prisma, tenantId),
  ]);
  const demo = waMode(cafe) === "demo";
  return {
    brand: cafeName(cafe), demo, broken: demo && cafe.waEnabled, ai: cafe.aiCopyOn && !!(await getTenantLLMConfig(cafe)).key,
    left: guests - people.length, rewards: people.length ? people[0].toReward !== null : true,
    groups: groupsOf(parseTiers(cafe.tiers)).map(({ has, ...group }) => {
      const inside = people.filter(has);
      return { ...group, people: inside.length, samples: inside.slice(0, 5).map(({ name, points, toReward, tier }) => ({ name, points, toReward, tier })) };
    }),
  };
}

// Writes the campaign and one message per person in one go; modules/marketing/send.js sends
// them. The owner confirmed an exact number, so a group that changed meanwhile is asked about
// again, and the same key can only start one campaign.
export async function startCampaign(gate, body) {
  const template = cleanTemplate(body.template), key = text(body.key, 80), { tenantId } = gate;
  if (key.length < 8) throw new AppError("A retry key is required.");
  const requestKey = `${tenantId}:${key}`;
  return withLock("campaign", tenantId, async (tx) => {
    const before = await tx.campaign.findUnique({ where: { requestKey } });
    if (before) {
      if (before.segment !== body.segment || before.template !== template) throw new AppError("This retry does not match the original request.", 409);
      return { id: before.id, people: before.audience };
    }
    const cafe = await tx.tenant.findUnique({ where: { id: tenantId } });
    const group = groupsOf(parseTiers(cafe.tiers)).find((g) => g.id === body.segment);
    if (!group) throw new AppError("Choose who should get the message.");
    const people = (await audience(tx, tenantId)).filter(group.has);
    if (!people.length) throw new AppError("Nobody in this group can get messages right now.");
    if (people.length !== wholeNumber(body.people)) {
      throw new AppError(`This group has just changed. It is ${peopleWord(people.length)} now. Check it and send again.`, 409, { people: people.length });
    }
    if (uses(template, "toReward") && people[0].toReward === null) throw new AppError("No reward is switched on, so there are no points to go. Take {toReward} out, or add a reward first.");
    const demo = waMode(cafe) === "demo";
    const campaign = await tx.campaign.create({
      data: { tenantId, name: group.label, segment: group.id, template, status: "sending", audience: people.length, requestKey },
    });
    for (let i = 0; i < people.length; i += 1000) {
      await tx.message.createMany({
        data: people.slice(i, i + 1000).map((p) => ({
          tenantId, campaignId: campaign.id, userId: p.id, kind: "campaign", toName: p.name || null, to: p.phone, status: "queued",
          body: personalize(template, p, cafeName(cafe)), provider: demo ? "demo" : null,
        })),
      });
    }
    await logActivity({ gate, tx, action: "campaign.send", target: group.label, meta: { people: people.length, ...(demo && { demo }) } });
    return { id: campaign.id, people: people.length };
  });
}

// What went out, newest first. The numbers are counted from the messages themselves.
export async function sentCampaigns(gate, { cursor } = {}) {
  const { tenantId } = gate;
  const found = await prisma.campaign.findMany({
    where: { tenantId, status: { not: "draft" } }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: PAGE + 1, ...(cursor ? { cursor: { id: String(cursor) }, skip: 1 } : {}),
  });
  const rows = found.slice(0, PAGE);
  const counts = await prisma.message.groupBy({ by: ["campaignId", "status", "error"], where: { tenantId, campaignId: { in: rows.map((c) => c.id) } }, _count: { _all: true } });
  return {
    next: found.length > PAGE ? rows.at(-1).id : null,
    rows: rows.map((c) => {
      const mine = counts.filter((m) => m.campaignId === c.id);
      const sum = (...states) => mine.filter((m) => states.includes(m.status)).reduce((n, m) => n + m._count._all, 0);
      const reasons = {};
      for (const m of mine) if (["failed", "skipped"].includes(m.status)) { const why = plainReason(m.error); reasons[why] = (reasons[why] || 0) + m._count._all; }
      return {
        id: c.id, group: c.name, text: c.template, at: c.createdAt, people: c.audience, sending: c.status === "sending",
        sent: sum("sent"), demo: sum("demo"), waiting: sum("queued", "sending"), missed: sum("failed", "skipped"), reasons: Object.entries(reasons).map(([why, count]) => ({ why, count })),
      };
    }),
  };
}
