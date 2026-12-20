import { recordAudit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { normaliseRole, platformCan, ROLE_LABEL } from "@/modules/access/rules";
import { notFound, text } from "@/modules/shared/errors";

// Everyone at every café, to look at. An account belongs to one café: the same phone number at
// two cafés is two people here, and nothing on this page can change or enter an account.

const PAGE = 30;
const ROLES = { guest: ["customer"], cashier: ["cashier"], manager: ["manager", "staff"], owner: ["owner", "admin"] };

// "%" and "_" mean "anything" to the database, so what somebody typed is taken literally.
const literal = (q) => q.replace(/[\\%_]/g, "\\$&");
export const like = (q) => ({ contains: literal(q), mode: "insensitive" });

// Enough to recognise somebody who is on the phone, not enough to write to them.
export const maskEmail = (s) => s.replace(/^(.)[^@]*@/, "$1•••@");
export const maskPhone = (s) => `•••••• ${s.slice(-4)}`;

// A guest who only gave a phone number has a made-up address, which is nobody's business.
const madeUp = /^p\d+@phone\./;
export function contact({ email, phone }, full) {
  const mail = !email || madeUp.test(email) ? "" : email;
  return full ? { email: mail, phone: phone || "" } : { email: maskEmail(mail), phone: phone ? maskPhone(phone) : "" };
}

// Whoever sees only a part of a contact has to know all of it to search by it. Otherwise the
// search box would give away, letter by letter, what is hidden.
export function contactMatch(q, full) {
  const digits = q.replace(/\D/g, "");
  return [
    { email: full ? like(q) : { equals: literal(q), mode: "insensitive" } },
    ...(full && digits.length >= 4 ? [{ phone: { contains: digits } }] : digits.length >= 10 ? [{ phone: { endsWith: digits.slice(-10) } }] : []),
  ];
}

export const roleName = (role) => (role === "customer" ? "Guest" : ROLE_LABEL[normaliseRole(role)] || role);
const fields = { id: true, name: true, email: true, phone: true, role: true, staffStatus: true, createdAt: true, lastSeenAt: true, tenant: { select: { id: true, name: true } } };

function shape(u, full) {
  const reach = contact(u, full);
  return {
    id: u.id, name: u.name || reach.email || reach.phone || "No name", ...reach, role: roleName(u.role), cafe: u.tenant,
    off: u.staffStatus === "disabled", joinedAt: u.createdAt, lastSeenAt: u.lastSeenAt,
  };
}

export async function findPeople(viewer, { q, role, cafe, after, take = PAGE }) {
  const full = platformCan(viewer.role, "users", true);
  const find = text(q, 120);
  const rows = await prisma.user.findMany({
    where: {
      tenantId: cafe ? text(cafe, 40) : { not: null },
      ...(Object.hasOwn(ROLES, role || "") ? { role: { in: ROLES[role] } } : {}),
      ...(find ? { OR: [{ name: like(find) }, ...contactMatch(find, full)] } : {}),
    },
    // Ids grow with time, so this is newest first without sorting everybody.
    select: fields, orderBy: { id: "desc" }, take: take + 1, ...(after ? { cursor: { id: String(after) }, skip: 1 } : {}),
  });
  return { rows: rows.slice(0, take).map((u) => shape(u, full)), next: rows.length > take ? rows[take - 1].id : null };
}

export async function peoplePage(viewer, filters) {
  const [found, cafes] = await Promise.all([
    findPeople(viewer, filters), prisma.tenant.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  return { ...found, cafes };
}

// One person with what a question is usually about: the last orders and where points came from.
export async function onePerson(viewer, id) {
  const u = await prisma.user.findFirst({
    where: { id: String(id), tenantId: { not: null } },
    select: {
      ...fields, points: true, branches: { select: { branch: { select: { name: true } } } },
      orders: { orderBy: { createdAt: "desc" }, take: 5, select: { id: true, orderNo: true, status: true, total: true, totalPaise: true, createdAt: true } },
    },
  });
  if (!u) throw notFound("That person");
  const guest = u.role === "customer";
  const history = guest ? await prisma.pointsEntry.findMany({
    where: { tenantId: u.tenant.id, userId: u.id }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 8, select: { id: true, delta: true, reason: true, createdAt: true },
  }) : [];
  await recordAudit({ person: viewer, action: "users.open", target: u.name, tenantId: u.tenant.id, meta: { person: u.id } });
  return {
    ...shape(u, platformCan(viewer.role, "users", true)), guest, points: u.points, history, outlets: u.branches.map((b) => b.branch.name),
    orders: u.orders.map((o) => ({ id: o.id, no: o.orderNo, status: o.status, at: o.createdAt, paise: o.totalPaise ?? o.total * 100 })),
  };
}
