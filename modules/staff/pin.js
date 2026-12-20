import { randomInt } from "node:crypto";
import { prisma } from "@/lib/db";
import { clearLimit, sharedLimit } from "@/lib/rateLimit";
import { can, normaliseRole } from "@/modules/access/rules";
import { secretMatches } from "@/modules/access/secrets";
import { AppError } from "@/modules/shared/errors";

// A six-digit PIN lets a manager approve something on a till that a cashier is signed in to.
const TOO_EASY = /^(\d)\1+$|^(012345|123456|234567|345678|456789|567890|654321|987654|876543|765432|543210)$/;

export function newPin() {
  for (;;) {
    const pin = String(randomInt(0, 1_000_000)).padStart(6, "0");
    if (!TOO_EASY.test(pin)) return pin;
  }
}

// Managers and owners who can approve `cap` at an outlet, other than the person asking.
export async function approversFor({ tenantId, branchId, cap, notId }) {
  const people = await prisma.user.findMany({
    where: {
      tenantId, staffStatus: "active", pinHash: { not: null }, id: { not: notId }, role: { in: ["owner", "admin", "manager", "staff"] },
      OR: [{ role: { in: ["owner", "admin", "staff"] } }, { branches: { some: { branchId } } }],
    },
    select: { id: true, name: true, email: true, role: true }, orderBy: { name: "asc" },
  });
  return people.filter((p) => can(p.role, cap)).map((p) => ({ id: p.id, name: p.name || p.email, role: normaliseRole(p.role) }));
}

// Checks the PIN of the manager standing at the till. The approver is never the person who
// is asking. Five wrong PINs stop that manager's approvals for a quarter of an hour, and the
// till as a whole gets twenty, so the PINs can't be tried out one after the other.
export async function approve({ gate, branchId, cap, approverId, pin, db = prisma }) {
  if (!approverId || !pin) throw new AppError("A manager has to approve this with their PIN.", 403, { needsApproval: cap });
  if (approverId === gate.staff.id) throw new AppError("Somebody else has to approve this.", 403, { needsApproval: cap });
  const approver = (await approversFor({ tenantId: gate.tenantId, branchId, cap, notId: gate.staff.id })).find((p) => p.id === approverId);
  const key = `pin:${gate.tenantId}:${approverId}`;
  const [one, all] = await Promise.all([
    sharedLimit(key, { limit: 5, windowMs: 900_000, db }),
    sharedLimit(`pin-by:${gate.staff.id}`, { limit: 20, windowMs: 900_000, db }),
  ]);
  if (!one.ok || !all.ok) throw new AppError("Too many wrong PINs. Try again in 15 minutes.", 429, { needsApproval: cap });
  const { pinHash } = (approver && await db.user.findUnique({ where: { id: approver.id }, select: { pinHash: true } })) || {};
  if (!(await secretMatches(String(pin), pinHash))) throw new AppError("That PIN isn't right.", 403, { needsApproval: cap });
  await clearLimit(key, db);
  return approver;
}
