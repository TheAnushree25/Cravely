import { prisma } from "@/lib/db";
import { logActivity } from "@/modules/activity/service";
import { movePoints } from "@/modules/customers/points";
import { siteOf } from "@/modules/customers/shares";
import { AppError, notFound, text, wholeNumber } from "@/modules/shared/errors";

const PAGE = 30;
const STATUS = ["pending", "approved", "rejected"];

// The address comes from a guest, so only a real web address becomes something to click.
const opens = (url) => { try { return ["https:", "http:"].includes(new URL(url).protocol) ? url : ""; } catch { return ""; } };

export async function listShares(gate, filters) {
  const status = STATUS.includes(filters.status) ? filters.status : "pending", page = wholeNumber(filters.page, { min: 1, max: 10_000, fallback: 1 });
  const [cafe, counts, posts] = await Promise.all([
    prisma.tenant.findUnique({ where: { id: gate.tenantId }, select: { sharePoints: true, shareEnabled: true } }),
    prisma.socialPost.groupBy({ by: ["status"], where: { tenantId: gate.tenantId }, _count: { _all: true } }),
    prisma.socialPost.findMany({
      where: { tenantId: gate.tenantId, status }, include: { user: { select: { name: true } } }, take: PAGE, skip: (page - 1) * PAGE,
      orderBy: status === "pending" ? [{ createdAt: "asc" }, { id: "asc" }] : [{ decidedAt: { sort: "desc", nulls: "last" } }, { id: "desc" }],
    }),
  ]);
  const count = Object.fromEntries(STATUS.map((s) => [s, counts.find((c) => c.status === s)?._count._all || 0]));
  if (!posts.length && page > 1) return listShares(gate, { status, page: 1 });
  return {
    status, counts: count, page, pages: Math.max(1, Math.ceil(count[status] / PAGE)), reward: cafe.sharePoints, on: cafe.shareEnabled,
    rows: posts.map((p) => ({
      id: p.id, name: p.user.name || "Guest", site: siteOf(p.url), url: opens(p.url), note: p.note, status: p.status, points: p.points,
      reason: p.reviewNote, by: p.decidedBy || "", sentAt: p.createdAt, decidedAt: p.decidedAt,
    })),
  };
}

// The status only moves away from "pending" once, and the points move in the same
// transaction, so two people pressing Approve together still pay the guest once.
export async function decideShare(gate, { id, action, reason }) {
  if (!["approve", "decline"].includes(action)) throw new AppError("Choose approve or decline.");
  const approve = action === "approve", why = text(reason, 200);
  if (!approve && why.length < 3) throw new AppError("Write a short reason. The guest sees it.");
  return prisma.$transaction(async (tx) => {
    const post = await tx.socialPost.findFirst({
      where: { id: String(id ?? ""), tenantId: gate.tenantId }, include: { user: { select: { name: true } }, tenant: { select: { sharePoints: true } } },
    });
    if (!post) throw notFound("That post");
    const status = approve ? "approved" : "rejected", points = approve ? post.tenant.sharePoints : 0;
    const flipped = await tx.socialPost.updateMany({
      where: { id: post.id, status: "pending" }, data: { status, points, reviewNote: why, decidedAt: new Date(), decidedBy: gate.staff.name },
    });
    if (!flipped.count) throw new AppError("Somebody already decided about this post. Refresh to see it.", 409);
    if (points) await movePoints(tx, { tenantId: gate.tenantId, userId: post.userId, delta: points, reason: "Shared post", actorId: gate.staff.id });
    await logActivity({ gate, tx, action: approve ? "share.approve" : "share.decline", target: post.user.name || "Guest", meta: approve ? { delta: points } : { reason: why } });
    return { status, points };
  });
}
