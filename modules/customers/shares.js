import { prisma } from "@/lib/db";
import { AppError, notFound } from "@/modules/shared/errors";
import { withLock } from "@/modules/shared/live";
import { clock, friendlyDay } from "@/modules/shared/time";

const DAY = 86_400_000;

// The address of a post, checked as far as that is possible without opening it.
export function cleanLink(value) {
  const typed = String(value || "").trim();
  let u = null;
  try { u = new URL(typed); } catch { /* not an address */ }
  if (!u || u.protocol !== "https:" || u.username || u.password || u.port || !/\.[a-z]{2,}$/i.test(u.hostname) || typed.length > 500) {
    throw new AppError("Paste the full link to your post. It starts with https://");
  }
  return u.href;
}

// Only the site's name is ever shown. The link itself comes from a guest and nobody checked it.
export function siteOf(url) {
  try { return new URL(url).hostname.replace(/^(www|m)\./, ""); } catch { return "Link"; }
}

const view = (p) => ({ id: p.id, site: siteOf(p.url), status: p.status, points: p.points, reason: p.reviewNote, sentAt: p.createdAt });

// One post in any 24 hours. The check and the new row happen while the guest is locked, so
// two phones can't both get in. A link that was sent before is answered with that post.
export async function submitShare({ tenant, userId, url, orderId }) {
  if (tenant.shareEnabled === false) throw new AppError("This café isn't giving points for posts right now.", 409);
  const link = cleanLink(url);
  return withLock("user", userId, async (tx) => {
    if (orderId && !(await tx.order.count({ where: { id: String(orderId), tenantId: tenant.id, userId } }))) throw notFound("That order");
    const sent = await tx.socialPost.findFirst({ where: { tenantId: tenant.id, url: link } });
    if (sent?.userId === userId) return { ...view(sent), repeat: true };
    if (sent) throw new AppError("Another guest has already sent this post.", 409);
    const last = await tx.socialPost.findFirst({
      where: { tenantId: tenant.id, userId, createdAt: { gt: new Date(Date.now() - DAY) } }, orderBy: { createdAt: "desc" },
    });
    if (last) {
      const next = new Date(last.createdAt.getTime() + DAY);
      throw new AppError(`You can send one post a day. The next one from ${friendlyDay(next).toLowerCase()}, ${clock(next)}.`, 429);
    }
    return view(await tx.socialPost.create({ data: { tenantId: tenant.id, userId, orderId: orderId ? String(orderId) : null, url: link } }));
  });
}

export async function sharesOf({ tenantId, userId }) {
  const posts = await prisma.socialPost.findMany({ where: { tenantId, userId }, orderBy: { createdAt: "desc" }, take: 30 });
  return posts.map(view);
}
