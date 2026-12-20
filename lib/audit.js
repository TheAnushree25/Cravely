import { prisma } from "./db";

// Records what the platform team does.
//
// recordAudit joins the change itself: pass `tx`, and the record is saved or undone
// together with it. logAudit is for things that only deserve a note, where a full disk
// must not stop the request.
export async function recordAudit({ person = null, action, target = null, tenantId = null, requestId = null, meta = null, tx = prisma }) {
  await tx.auditLog.create({
    data: {
      actorId: person?.id || null, actorEmail: person?.email || null, actorRole: person?.role || null,
      action, target: target === null ? null : String(target).slice(0, 200), tenantId, requestId,
      meta: meta ? JSON.stringify(meta) : null,
    },
  });
}

export async function logAudit({ session, action, target = null, tenantId = null, meta = null }) {
  const user = session?.user;
  try {
    await recordAudit({ person: user && { id: user.id, email: user.email, role: user.role }, action, target, tenantId, meta });
  } catch (e) {
    console.error("[audit] could not record", action, e?.code || e?.message);
  }
}
