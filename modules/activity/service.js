import { prisma } from "@/lib/db";
import { ACTIONS } from "./actions";

// Records one action. Pass `tx` to have it commit or roll back with the change itself.
// The actor's name and role are copied in, so the past stays readable after they leave.
export async function logActivity({ gate, branchId = null, action, target = "", meta = {}, tx = prisma }) {
  if (!ACTIONS[action]) throw new Error(`Unknown activity action: ${action}`);
  await tx.activityLog.create({
    data: {
      tenantId: gate.tenantId, branchId, action,
      actorId: gate.staff?.id || null, actorName: gate.staff?.name || "System", actorRole: gate.staff?.role || "system",
      target: String(target).slice(0, 160), meta: JSON.stringify(meta),
    },
  });
}
