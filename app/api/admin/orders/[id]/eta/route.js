import { prisma } from "@/lib/db";
import { inScope, requireStaff } from "@/modules/access/guard";
import { assertSameOrigin } from "@/modules/access/origin";
import { logActivity } from "@/modules/activity/service";
import { AppError, notFound, text, wholeNumber } from "@/modules/shared/errors";
import { api, readJson } from "@/modules/shared/http";
import { bumpRev } from "@/modules/shared/live";

export const dynamic = "force-dynamic";

// The kitchen tells the guest it takes longer, or goes faster, than the estimate.
export const POST = api(async (req, params) => {
  assertSameOrigin(req);
  const gate = await requireStaff("orders.advance");
  const body = await readJson(req);
  const minutes = wholeNumber(body.remainingMins, { min: 1, max: 90 });
  const reason = text(body.reason, 160);
  if (minutes === null) throw new AppError("Choose between 1 and 90 minutes.");
  const order = await prisma.order.findFirst({ where: { id: params.id, tenantId: gate.tenantId } });
  if (!order || !inScope(gate, order.branchId)) throw notFound("That order");
  if (body.expectedVersion && body.expectedVersion !== order.version) throw new AppError("This ticket just changed. Take another look.", 409);
  if (!["placed", "preparing"].includes(order.status) || order.paymentStatus !== "paid") throw new AppError("This ticket isn't being made any more.", 409);

  const now = Date.now(), high = new Date(now + minutes * 60_000);
  return prisma.$transaction(async (tx) => {
    if (order.branchId) await bumpRev(tx, order.branchId);
    const won = await tx.order.updateMany({ where: { id: order.id, version: order.version }, data: {
      etaHighAt: high, etaLowAt: new Date(Math.max(now, high.getTime() - 2 * 60_000)), etaUpdatedAt: new Date(now), etaSource: "override", etaOverrideUntil: high, version: { increment: 1 },
    } });
    if (!won.count) throw new AppError("This ticket just changed. Take another look.", 409);
    await tx.orderEvent.create({ data: {
      orderId: order.id, version: order.version + 1, tenantId: order.tenantId, branchId: order.branchId, type: "eta", actorId: gate.staff.id, publicPayload: JSON.stringify({ etaHighAt: high }),
    } });
    await logActivity({ tx, gate, branchId: order.branchId, action: "order.eta", target: order.orderNo || order.id, meta: { remaining: minutes, ...(reason ? { reason } : {}) } });
    return { id: order.id, etaHighAt: high, version: order.version + 1 };
  });
});
