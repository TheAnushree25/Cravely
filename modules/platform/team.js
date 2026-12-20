import { recordAudit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { cleanEmail } from "@/modules/access/password";
import { PLATFORM_ROLES } from "@/modules/access/rules";
import { AppError, notFound, text } from "@/modules/shared/errors";
import { withLock } from "@/modules/shared/live";
import { issueInvite, revokeInvites } from "@/modules/staff/invitations";

// The people who run the platform. Only owners open this, see requirePlatform("team").

const TEAM = { role: "superadmin", tenantId: null };
const fields = { id: true, name: true, email: true, platformRole: true, staffStatus: true, lastSeenAt: true };
const ORDER = ["active", "invited", "disabled"];

function stepsFor(person, u) {
  if (u.id === person.id) return ["signout"];
  if (u.staffStatus === "disabled") return ["enable"];
  return u.staffStatus === "active" ? ["role", "link", "signout", "disable"] : ["role", "link", "disable"];
}

export async function teamPage(person) {
  const users = await prisma.user.findMany({ where: TEAM, select: fields, orderBy: [{ createdAt: "asc" }, { id: "asc" }] });
  const links = await prisma.staffInvite.findMany({
    where: { userId: { in: users.map((u) => u.id) }, usedAt: null, revokedAt: null, expiresAt: { gt: new Date() } }, select: { userId: true },
  });
  const waiting = new Set(links.map((l) => l.userId));
  return {
    me: person.id,
    rows: users.sort((a, b) => ORDER.indexOf(a.staffStatus) - ORDER.indexOf(b.staffStatus)).map((u) => ({
      id: u.id, name: u.name || "", email: u.email, role: u.platformRole, status: u.staffStatus, lastSeenAt: u.lastSeenAt,
      hasLink: waiting.has(u.id), steps: stepsFor(person, u),
    })),
  };
}

// Changes to the team wait for each other, and whoever makes one has to be an active owner at
// that very moment. Nobody can change their own account, so there is always one owner left.
const changing = (person, work) => withLock("platform", "team", async (tx) => {
  const owner = await tx.user.count({ where: { ...TEAM, id: person.id, platformRole: "owner", staffStatus: "active" } });
  if (!owner) throw new AppError("Your role doesn't allow that.", 403);
  return work(tx);
});

async function member(tx, person, id, { self = false } = {}) {
  const u = await tx.user.findFirst({ where: { ...TEAM, id: String(id) }, select: fields });
  if (!u) throw notFound("That person");
  if (u.id === person.id && !self) throw new AppError("You can't change your own account here.", 403);
  return u;
}

const late = () => new AppError("That has already changed. Refresh to see the latest.", 409);
const note = (tx, person, action, u, meta) => recordAudit({ tx, person, action: `platform.team.${action}`, target: u.email, meta });
const pickRole = (role) => { if (!PLATFORM_ROLES.includes(role)) throw new AppError("Choose a role."); return role; };
const ended = { sessionEpoch: { increment: 1 } };

export async function inviteMember(person, body) {
  const email = cleanEmail(body.email);
  if (!email) throw new AppError("Enter a valid email address.");
  const name = text(body.name, 80);
  if (!name) throw new AppError("Enter their name.");
  const role = pickRole(body.role);
  return changing(person, async (tx) => {
    const team = await tx.user.findMany({ where: TEAM, select: { email: true } });
    if (team.some((u) => u.email.toLowerCase() === email)) throw new AppError("Someone on the team already has this email address.", 409);
    const user = await tx.user.create({ data: { ...TEAM, email, name, platformRole: role, password: "", staffStatus: "invited" } });
    const token = await issueInvite(tx, { userId: user.id, createdBy: person.id });
    await note(tx, person, "invite", user, { role });
    return { id: user.id, name, token };
  });
}

// For an invitation that ran out, or someone who forgot their password.
export const newTeamLink = (person, id) => changing(person, async (tx) => {
  const u = await member(tx, person, id);
  if (u.staffStatus === "disabled") throw late();
  const token = await issueInvite(tx, { userId: u.id, createdBy: person.id });
  await note(tx, person, "link", u);
  return { id: u.id, name: u.name, token };
});

export const changeTeamRole = (person, id, wanted) => changing(person, async (tx) => {
  const role = pickRole(wanted);
  const u = await member(tx, person, id);
  if (u.staffStatus === "disabled") throw late();
  if (u.platformRole === role) return { role };
  await tx.user.update({ where: { id: u.id }, data: { platformRole: role, ...ended } });
  await note(tx, person, "role", u, { from: u.platformRole, to: role });
  return { role };
});

export const disableMember = (person, id) => changing(person, async (tx) => {
  const u = await member(tx, person, id);
  if (u.staffStatus === "disabled") throw late();
  await revokeInvites(tx, u.id);
  await tx.user.update({ where: { id: u.id }, data: { staffStatus: "disabled", ...ended } });
  await note(tx, person, "deactivate", u);
  return { status: "disabled" };
});

// They choose a new password on the way back in, so the old one is worth nothing.
export const enableMember = (person, id) => changing(person, async (tx) => {
  const u = await member(tx, person, id);
  if (u.staffStatus !== "disabled") throw late();
  await tx.user.update({ where: { id: u.id }, data: { staffStatus: "invited", password: "", ...ended } });
  const token = await issueInvite(tx, { userId: u.id, createdBy: person.id });
  await note(tx, person, "enable", u);
  return { id: u.id, name: u.name, token };
});

export const signOutMember = (person, id) => changing(person, async (tx) => {
  const u = await member(tx, person, id, { self: true });
  await tx.user.update({ where: { id: u.id }, data: ended });
  await note(tx, person, "revoke", u);
  return { ok: true };
});
