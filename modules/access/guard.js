import { getHostTenant } from "@/lib/tenant";
import { audienceForRole } from "./sessions";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { AppError, notFound } from "@/modules/shared/errors";
import { can, isStaffRole, normaliseRole, platformCan } from "./rules";

const HOUR = 3_600_000;
const STAFF_SESSION_MS = 12 * HOUR;
const PLATFORM_SESSION_MS = 8 * HOUR;
const SEEN_EVERY_MS = 5 * 60_000;

// The signed-in person, read from the database on every request. The session cookie
// only says who they were when they signed in; someone who was demoted, put on leave
// or signed out everywhere must lose access on their very next click.
async function loadPerson(maxAgeMs) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) throw new AppError("Please sign in.", 401);
  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: {
      id: true, name: true, email: true, role: true, tenantId: true, staffStatus: true, platformRole: true,
      sessionEpoch: true, lastSeenAt: true, branches: { select: { branchId: true } },
    },
  });
  if (!user) throw new AppError("Please sign in.", 401);
  const ended = (session.user.epoch ?? 0) !== user.sessionEpoch || Date.now() - (session.user.signedInAt || 0) > maxAgeMs;
  if (session.user.audience !== audienceForRole(user.role) || (session.user.tenantId ?? null) !== user.tenantId) throw new AppError("Please sign in.", 401);
  return { session, user, ended };
}

function touch(user) {
  if (user.lastSeenAt && Date.now() - user.lastSeenAt.getTime() < SEEN_EVERY_MS) return;
  prisma.user.update({ where: { id: user.id }, data: { lastSeenAt: new Date() } }).catch(() => {});
}

// What the team of a suspended café can still open: why it is suspended, and the way back.
const WHILE_SUSPENDED = new Set(["subscription", "support"]);

// Café team. Throws unless the person holds `cap`. `branchIds` is null when they may
// see every outlet, otherwise the exact list they work at (possibly empty).
export async function requireStaff(cap) {
  const { session, user, ended } = await loadPerson(STAFF_SESSION_MS);
  if (!isStaffRole(user.role) || !user.tenantId) throw new AppError("This area is for café staff.", 403);
  if (ended || user.staffStatus !== "active") throw new AppError("Your session has ended. Please sign in again.", 401);
  const serving = await getHostTenant();
  if (!serving || serving.id !== user.tenantId) throw new AppError("This account belongs to another café.", 403);
  if (cap && !can(user.role, cap)) throw new AppError("Your role doesn't allow that.", 403);
  if (serving.status === "suspended" && cap && !WHILE_SUSPENDED.has(cap)) throw new AppError("This café is suspended. Open your plan to see why, or write to support.", 403, { suspended: true });
  touch(user);
  const role = normaliseRole(user.role);
  const everywhere = role === "owner" || user.role === "staff"; // "staff" accounts predate outlets
  return {
    session,
    tenantId: user.tenantId,
    staff: { id: user.id, name: user.name || user.email, email: user.email, role },
    branchIds: everywhere ? null : user.branches.map((b) => b.branchId),
  };
}

export const inScope = (gate, branchId) => gate.branchIds === null || gate.branchIds.includes(branchId);

// Adds the person's outlets to a query. An outlet they don't work at simply isn't there.
export const branchWhere = (gate, branchId = null) => {
  if (branchId) return { branchId: inScope(gate, branchId) ? branchId : "none" };
  return gate.branchIds === null ? {} : { branchId: { in: gate.branchIds } };
};

// One outlet this person may work with: the one asked for, or their first.
export async function staffBranch(gate, branchId) {
  if (branchId && !inScope(gate, branchId)) throw notFound("That outlet");
  const branch = await prisma.branch.findFirst({
    where: { tenantId: gate.tenantId, archived: false, ...(branchId ? { id: branchId } : gate.branchIds ? { id: { in: gate.branchIds } } : {}) },
    orderBy: [{ sort: "asc" }, { createdAt: "asc" }],
  });
  if (!branch) throw notFound(branchId ? "That outlet" : "An outlet you work at");
  return branch;
}

// Platform team.
export async function requirePlatform(area, write = false) {
  const { session, user, ended } = await loadPerson(PLATFORM_SESSION_MS);
  if (user.role !== "superadmin") throw new AppError("This is the platform console.", 403);
  if (ended || user.staffStatus !== "active") throw new AppError("Your session has ended. Please sign in again.", 401);
  const role = user.platformRole;
  if (!role) throw new AppError("This platform account has no assigned role.", 403);
  if (area && !platformCan(role, area, write)) throw new AppError("Your role doesn't allow that.", 403);
  touch(user);
  return { session, person: { id: user.id, name: user.name || user.email, email: user.email, role } };
}

// A diner, when one is signed in. Never throws: most storefront pages work for guests.
// Read fresh each time, so "sign out everywhere" counts for guests as well.
export async function currentDiner(tenantId) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id || !tenantId) return null;
  const user = await prisma.user.findFirst({
    where: { id: session.user.id, tenantId },
    select: {
      id: true, name: true, phone: true, phoneVerified: true, email: true, points: true, role: true, waOptIn: true,
      profileRev: true, sessionEpoch: true, createdAt: true,
    },
  });
  return user && user.sessionEpoch === (session.user.epoch ?? 0) ? user : null;
}
