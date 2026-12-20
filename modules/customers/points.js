import { prisma } from "@/lib/db";
import { can } from "@/modules/access/rules";
import { logActivity } from "@/modules/activity/service";
import { AppError, notFound, text, wholeNumber } from "@/modules/shared/errors";
import { withIdempotency } from "@/modules/shared/idempotency";

const MOST = 100_000;

// Changes one balance inside a transaction that is already open. The guest's row is locked
// first, so changes follow each other, and every one of them leaves a line in the ledger.
export async function movePoints(tx, { tenantId, userId, delta, reason, actorId = null, orderId = null, seen }) {
  const [guest] = await tx.$queryRaw`select "points" from "User" where "id" = ${userId} and "tenantId" = ${tenantId} for update`;
  if (!guest) throw notFound("That customer");
  if (seen !== undefined && seen !== guest.points) {
    throw new AppError(`The balance has changed to ${guest.points} points. Check it and try again.`, 409, { points: guest.points });
  }
  const points = guest.points + delta;
  if (points < 0) throw new AppError(`They only have ${guest.points} points, so you can't take away ${-delta}.`);
  await tx.user.update({ where: { id: userId }, data: { points } });
  await tx.pointsEntry.create({ data: { tenantId, userId, delta, reason, actorId, orderId } });
  return points;
}

// `seen` is the balance on the owner's screen. Points the guest earned or spent since then
// are shown first instead of being decided about unseen.
export async function adjustPoints(gate, id, { delta, reason, seen, key }) {
  if (!can(gate.staff.role, "customers.points")) throw new AppError("Only the owner can change points.", 403);
  const change = wholeNumber(delta, { min: -MOST, max: MOST }), why = text(reason, 120), balance = wholeNumber(seen);
  if (!change) throw new AppError("Enter how many points to add or take away.");
  if (why.length < 3) throw new AppError("Write a short reason, so it still makes sense later.");
  if (balance === null) throw new AppError("Open the customer again to see the latest balance.");
  const guest = await prisma.user.findFirst({ where: { id: String(id), tenantId: gate.tenantId, role: "customer" }, select: { id: true, name: true } });
  if (!guest) throw notFound("That customer");
  return withIdempotency({
    tenantId: gate.tenantId, scope: `tenant:${gate.tenantId}`, actorKey: gate.staff.id, operation: "customer.points",
    key: text(key, 80), payload: { id: guest.id, change, why },
  }, async (tx) => {
    const points = await movePoints(tx, { tenantId: gate.tenantId, userId: guest.id, delta: change, reason: why, actorId: gate.staff.id, seen: balance });
    await logActivity({ gate, tx, action: "customer.points", target: guest.name || "Guest", meta: { delta: change, reason: why } });
    return { points };
  });
}
