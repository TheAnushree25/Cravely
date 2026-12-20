import { prisma } from "@/lib/db";
import { can, normaliseRole } from "@/modules/access/rules";
import { cleanEmail } from "@/modules/access/password";
import { hashSecret, secretMatches } from "@/modules/access/secrets";
import { sharedLimit } from "@/lib/rateLimit";
import { logActivity } from "@/modules/activity/service";
import { AppError, notFound, text } from "@/modules/shared/errors";
import { withLock } from "@/modules/shared/live";
import { issueInvite, revokeInvites } from "./invitations";
import { newPin } from "./pin";
import { nextSteps, roleLabel, STATUS_MOVES, whyNot } from "./rules";

const TEAM = ["owner", "manager", "cashier", "admin", "staff"];
const person = { id: true, name: true, email: true, phone: true, role: true, staffStatus: true, lastSeenAt: true, pinHash: true, createdAt: true, branches: { select: { branchId: true } } };
const shape = (u) => ({ id: u.id, name: u.name || "", email: u.email, role: normaliseRole(u.role), status: u.staffStatus, branchIds: u.branches.map((b) => b.branchId) });

// Old "staff" accounts and owners work everywhere; everyone else only where they were put.
const everywhere = (u) => ["owner", "admin", "staff"].includes(u.role);

// The team as the signed-in person may see it. A manager sees the people at their outlets.
export async function directory(gate) {
  const [users, branches, invites] = await Promise.all([
    prisma.user.findMany({
      where: {
        tenantId: gate.tenantId, role: { in: TEAM },
        ...(gate.branchIds === null ? {} : { OR: [{ id: gate.staff.id }, { role: { in: ["manager", "cashier"] }, branches: { some: { branchId: { in: gate.branchIds } } } }] }),
      },
      select: person, orderBy: [{ createdAt: "asc" }],
    }),
    prisma.branch.findMany({ where: { tenantId: gate.tenantId, archived: false, ...(gate.branchIds === null ? {} : { id: { in: gate.branchIds } }) }, select: { id: true, name: true }, orderBy: [{ sort: "asc" }, { createdAt: "asc" }] }),
    prisma.staffInvite.findMany({ where: { usedAt: null, revokedAt: null, expiresAt: { gt: new Date() } }, select: { userId: true, expiresAt: true } }),
  ]);
  const linkUntil = new Map(invites.map((i) => [i.userId, i.expiresAt]));
  const known = new Set(branches.map((b) => b.id));
  return {
    branches,
    me: gate.staff.id,
    roles: can(gate.staff.role, "staff.manage") ? ["cashier", "manager"] : ["cashier"],
    rows: users.map((u) => {
      const p = shape(u);
      return {
        ...p, phone: u.phone || "", roleLabel: roleLabel(u.role), everywhere: everywhere(u),
        branchIds: p.branchIds.filter((id) => known.has(id)), elsewhere: p.branchIds.filter((id) => !known.has(id)).length,
        lastSeenAt: u.lastSeenAt, hasPin: !!u.pinHash, linkUntil: linkUntil.get(u.id) || null, steps: nextSteps(gate, p),
      };
    }),
  };
}

async function target(tx, gate, id, options) {
  const u = await tx.user.findFirst({ where: { id: String(id), tenantId: gate.tenantId, role: { in: TEAM } }, select: person });
  if (!u) throw notFound("That person");
  const p = shape(u);
  const reason = whyNot(gate, p, options);
  if (reason) throw new AppError(reason, 403);
  return p;
}

// Outlets from a form, checked against what this person may hand out.
async function pickOutlets(tx, gate, ids) {
  const asked = [...new Set((Array.isArray(ids) ? ids : []).map(String))];
  if (!asked.length) throw new AppError("Choose at least one outlet.");
  const rows = await tx.branch.findMany({ where: { tenantId: gate.tenantId, archived: false, id: { in: asked } }, select: { id: true, name: true } });
  if (rows.length !== asked.length || (gate.branchIds !== null && asked.some((id) => !gate.branchIds.includes(id)))) throw notFound("One of those outlets");
  return rows;
}

const pickRole = (gate, role) => {
  if (!["manager", "cashier"].includes(role)) throw new AppError("Choose manager or cashier.");
  if (role === "manager" && !can(gate.staff.role, "staff.manage")) throw new AppError("Only the owner can add a manager.", 403);
  return role;
};

// Changes to one café's team wait for each other, so two people pressing at once can't
// both pass a check that only one of them should.
const changing = (gate, work) => withLock("staff", gate.tenantId, work);

export async function invite(gate, body) {
  const email = cleanEmail(body.email);
  if (!email) throw new AppError("Enter a valid email address.");
  const name = text(body.name, 80);
  if (!name) throw new AppError("Enter their name.");
  const role = pickRole(gate, body.role);
  return changing(gate, async (tx) => {
    const outlets = await pickOutlets(tx, gate, body.branchIds);
    const taken = await tx.user.findFirst({ where: { tenantId: gate.tenantId, email }, select: { role: true } });
    if (taken?.role === "customer") throw new AppError("A guest already uses this email address. Please use a different one for work.", 409);
    if (taken) throw new AppError("Someone on the team already has this email address.", 409);
    const user = await tx.user.create({
      data: { tenantId: gate.tenantId, email, name, role, password: "", staffStatus: "invited", branches: { create: outlets.map((b) => ({ branchId: b.id })) } },
    });
    const token = await issueInvite(tx, { userId: user.id, createdBy: gate.staff.id });
    await logActivity({ gate, tx, action: "staff.invite", target: name, meta: { role, outlets: outlets.map((b) => b.name) }, branchId: outlets.length === 1 ? outlets[0].id : null });
    return { id: user.id, name, token };
  });
}

// A fresh link: for an invitation that ran out, or for someone who forgot their password.
export const newLink = (gate, id) => changing(gate, async (tx) => {
  const p = await target(tx, gate, id);
  if (!["invited", "active"].includes(p.status)) throw new AppError("Bring them back first, then make a link.");
  const token = await issueInvite(tx, { userId: p.id, createdBy: gate.staff.id });
  await logActivity({ gate, tx, action: "staff.link", target: p.name || p.email });
  return { id: p.id, name: p.name, token };
});

export const changeStatus = (gate, id, move) => changing(gate, async (tx) => {
  const p = await target(tx, gate, id);
  const step = Object.hasOwn(STATUS_MOVES, move) ? STATUS_MOVES[move] : null;
  if (!step || !step.from.includes(p.status)) throw new AppError("That has already changed. Refresh to see the latest.", 409);
  if (step.to === "disabled") await revokeInvites(tx, p.id);
  await tx.user.update({ where: { id: p.id }, data: { staffStatus: step.to, sessionEpoch: { increment: 1 } } });
  await logActivity({ gate, tx, action: step.to === "disabled" ? "staff.deactivate" : "staff.leave", target: p.name || p.email, meta: { status: step.to } });
  return { status: step.to };
});

// Someone who left comes back with a new link, so an old password or PIN is worth nothing.
export const reactivate = (gate, id) => changing(gate, async (tx) => {
  const p = await target(tx, gate, id);
  if (p.status !== "disabled") throw new AppError("That has already changed. Refresh to see the latest.", 409);
  await tx.user.update({ where: { id: p.id }, data: { staffStatus: "invited", password: "", pinHash: null, sessionEpoch: { increment: 1 } } });
  const token = await issueInvite(tx, { userId: p.id, createdBy: gate.staff.id });
  await logActivity({ gate, tx, action: "staff.invite", target: p.name || p.email, meta: { role: p.role, again: true } });
  return { id: p.id, name: p.name, token };
});

export const changeRole = (gate, id, wanted) => changing(gate, async (tx) => {
  const p = await target(tx, gate, id);
  const role = pickRole(gate, wanted);
  if (role === p.role) return { role };
  if (!p.branchIds.length) throw new AppError("Give them an outlet first.");
  await tx.user.update({ where: { id: p.id }, data: { role, sessionEpoch: { increment: 1 }, ...(role === "cashier" ? { pinHash: null } : {}) } });
  await logActivity({ gate, tx, action: "staff.role", target: p.name || p.email, meta: { from: p.role, to: role } });
  return { role };
});

export const changeOutlets = (gate, id, branchIds) => changing(gate, async (tx) => {
  const p = await target(tx, gate, id);
  const outlets = await pickOutlets(tx, gate, branchIds);
  await tx.staffBranch.deleteMany({ where: { userId: p.id } });
  await tx.staffBranch.createMany({ data: outlets.map((b) => ({ userId: p.id, branchId: b.id })) });
  // An old "staff" account worked everywhere; choosing outlets turns it into a manager there.
  await tx.user.update({ where: { id: p.id }, data: { role: p.role, sessionEpoch: { increment: 1 } } });
  await logActivity({ gate, tx, action: "staff.outlets", target: p.name || p.email, meta: { outlets: outlets.map((b) => b.name) } });
  return { branchIds: outlets.map((b) => b.id) };
});

// The new PIN is shown once, to whoever asked for it. Changing one's own needs the
// password, so a till left signed in can't be used to give itself approvals.
export async function resetPin(gate, id, { password } = {}) {
  const mine = id === gate.staff.id;
  if (mine) {
    if (!(await sharedLimit(`own-pin:${id}`, { limit: 5, windowMs: 900_000 })).ok) throw new AppError("Too many tries. Please wait 15 minutes.", 429);
    const me = await prisma.user.findUnique({ where: { id }, select: { password: true } });
    if (!(await secretMatches(password || "", me?.password))) throw new AppError("That password isn't right.", 403);
  }
  const pin = newPin();
  const pinHash = await hashSecret(pin);
  return changing(gate, async (tx) => {
    const p = await target(tx, gate, id, { self: mine });
    if (p.status !== "active") throw new AppError("They need to be active to have a PIN.");
    await tx.user.update({ where: { id: p.id }, data: { pinHash } });
    await logActivity({ gate, tx, action: "staff.pin", target: p.name || p.email });
    return { pin };
  });
}
