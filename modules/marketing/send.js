import { prisma } from "@/lib/db";
import { deliverWhatsApp } from "@/lib/whatsapp-delivery.mjs";

const MINUTE = 60_000, GROUP = 10, MOST = 60;

// Sends what campaigns and reminders have queued; the jobs runner calls it twice a minute.
// A message is claimed before it goes out (status "sending", the time kept in "error"), so
// two copies of the app never send the same one.
export async function sendQueued({ db = prisma, now = new Date() } = {}) {
  await giveUp(db, now);
  const started = Date.now(), done = {};
  let taken = 0;
  while (taken < MOST && Date.now() - started < 20_000) {
    const group = await claim(db, now);
    if (!group.length) break;
    taken += group.length;
    for (const status of await deliver(db, group)) done[status] = (done[status] || 0) + 1;
  }
  await db.$executeRaw`
    update "Campaign" c set "status" = 'sent', "sentCount" = (select count(*) from "Message" m where m."campaignId" = c."id" and m."status" = 'sent')
    where c."status" = 'sending' and not exists (select 1 from "Message" m where m."campaignId" = c."id" and m."status" in ('queued', 'sending'))`;
  return taken ? Object.entries(done).map(([status, n]) => `${n} ${status}`).join(", ") : undefined;
}

// One that was claimed and never finished may have arrived, so it is not sent again. One that
// waited for a day, because the server was off, would come out of nowhere.
async function giveUp(db, now) {
  const ours = { kind: { in: ["campaign", "nudge"] } }, before = (minutes) => new Date(now.getTime() - minutes * MINUTE);
  await db.message.updateMany({ where: { ...ours, status: "sending", error: { lt: before(10).toISOString() } }, data: { status: "failed", error: "Interrupted, it may have arrived" } });
  await db.message.updateMany({ where: { ...ours, status: "queued", createdAt: { lt: before(24 * 60) } }, data: { status: "skipped", error: "Waited for more than a day" } });
}

// Cafés take turns, so a big campaign doesn't hold up everybody else's.
const claim = (db, now) => db.$queryRaw`
  update "Message" set "status" = 'sending', "error" = ${now.toISOString()}
  where "status" = 'queued' and "id" in (
    select "id" from (
      select "id", "createdAt", row_number() over (partition by "tenantId" order by "createdAt", "id") as "turn"
      from "Message" where "status" = 'queued' and "kind" in ('campaign', 'nudge')
    ) waiting order by "turn", "createdAt", "id" limit ${GROUP})
  returning "id", "tenantId", "userId", "kind", "to", "body", "provider"`;

// Things may have changed since the message was written.
function whyNot(message, cafe, guest) {
  if (!guest?.waOptIn) return "Doesn't want messages any more";
  if (guest.phone !== message.to) return "Changed their number";
  if (cafe.status === "suspended") return "The café is switched off";
  if (message.kind === "nudge" && !cafe.waNudges) return "Reminders are switched off";
  return "";
}

async function deliver(db, group) {
  const [cafes, guests] = await Promise.all([
    db.tenant.findMany({ where: { id: { in: group.map((m) => m.tenantId) } } }),
    db.user.findMany({ where: { id: { in: group.map((m) => m.userId) } }, select: { id: true, phone: true, waOptIn: true } }),
  ]);
  return Promise.all(group.map(async (m) => {
    const cafe = cafes.find((c) => c.id === m.tenantId), reason = whyNot(m, cafe, guests.find((g) => g.id === m.userId));
    if (reason) return (await db.message.update({ where: { id: m.id }, data: { status: "skipped", error: reason } })).status;
    // Written in demo mode, it stays a demo, even when WhatsApp was connected a moment later.
    const tenant = m.provider === "demo" ? { ...cafe, waEnabled: false } : cafe;
    return (await deliverWhatsApp(db, { tenant, to: m.to, body: m.body, messageId: m.id, kind: m.kind })).status;
  }));
}
