import { recordAudit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { normaliseRole } from "@/modules/access/rules";
import { passwordProblem } from "@/modules/access/password";
import { hashSecret } from "@/modules/access/secrets";
import { ACTIONS } from "@/modules/activity/actions";
import { AppError } from "@/modules/shared/errors";
import { hashToken, newToken } from "@/modules/shared/ids";
import { INVITE_HOURS } from "./rules";

// One link lets one person choose their password: a new team member, an owner whose café
// was just set up, someone on the platform team, or any of them after forgetting it. Only
// the link's fingerprint is stored, it works once, and a newer link cancels the older ones.

export const INVITE_COOKIE = "atlas_invite";
export const inviteCookie = {
  httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 30 * 60,
};

export async function issueInvite(tx, { userId, createdBy = null }) {
  const token = newToken(32);
  const now = new Date();
  await tx.staffInvite.updateMany({ where: { userId, usedAt: null, revokedAt: null }, data: { revokedAt: now } });
  await tx.staffInvite.create({ data: { userId, createdBy, tokenHash: hashToken(token), expiresAt: new Date(now.getTime() + INVITE_HOURS * 3_600_000) } });
  return token;
}

export const revokeInvites = (tx, userId) =>
  tx.staffInvite.updateMany({ where: { userId, usedAt: null, revokedAt: null }, data: { revokedAt: new Date() } });

const usable = () => ({ usedAt: null, revokedAt: null, expiresAt: { gt: new Date() } });

// `tenantId` is the café whose address the link was opened on, or null on the platform
// console. A link only works at the place it was made for.
export async function readInvite(token, tenantId) {
  if (typeof token !== "string" || token.length < 20 || token.length > 100) return null;
  const invite = await prisma.staffInvite.findFirst({ where: { tokenHash: hashToken(token), ...usable() } });
  const person = invite && (await prisma.user.findUnique({
    where: { id: invite.userId },
    select: { id: true, name: true, email: true, role: true, staffStatus: true, tenantId: true, tenant: { select: { name: true } } },
  }));
  if (!person || person.staffStatus === "disabled" || person.role === "customer" || person.tenantId !== (tenantId ?? null)) return null;
  return { id: invite.id, person };
}

const gone = () => new AppError("This link has expired or was already used. Ask for a new one.", 400, { reason: "gone" });

export async function acceptInvite({ token, password, tenantId }) {
  const invite = await readInvite(token, tenantId);
  if (!invite) throw gone();
  const { person } = invite;
  const problem = passwordProblem(password, { email: person.email });
  if (problem) throw new AppError("Choose another password.", 400, { reason: problem });
  const hash = await hashSecret(password);
  const joining = person.staffStatus === "invited";

  await prisma.$transaction(async (tx) => {
    // Both claims have to succeed, so a link sent twice, or cancelled a moment ago, sets
    // nothing.
    const claimed = await tx.staffInvite.updateMany({ where: { id: invite.id, ...usable() }, data: { usedAt: new Date() } });
    const changed = claimed.count && await tx.user.updateMany({
      where: { id: person.id, tenantId: person.tenantId, staffStatus: { not: "disabled" } },
      data: {
        password: hash, failedLogins: 0, lockedUntil: null, sessionEpoch: { increment: 1 },
        ...(joining ? { staffStatus: "active" } : {}),
      },
    });
    if (!changed || !changed.count) throw gone();
    await tx.staffInvite.updateMany({ where: { userId: person.id, usedAt: null, revokedAt: null }, data: { revokedAt: new Date() } });
    const action = joining ? "staff.accept" : "staff.password";
    if (person.tenantId) {
      if (!ACTIONS[action]) throw new Error(`Unknown activity action: ${action}`);
      await tx.activityLog.create({
        data: { tenantId: person.tenantId, action, actorId: person.id, actorName: person.name || person.email, actorRole: normaliseRole(person.role), target: person.email, meta: "{}" },
      });
    } else {
      await recordAudit({ tx, person: { id: person.id, email: person.email, role: "superadmin" }, action: joining ? "platform.team.accept" : "platform.team.password", target: person.email });
    }
  });
  return { email: person.email };
}
