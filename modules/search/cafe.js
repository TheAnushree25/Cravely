import { prisma } from "@/lib/db";
import { can } from "@/modules/access/rules";
import { cafeNav } from "@/modules/access/nav";
import { AppError } from "@/modules/shared/errors";
import { formatPaise } from "@/modules/shared/money";
import { stamp } from "@/modules/shared/time";
import { roleLabel, STATUS_LABEL } from "@/modules/staff/rules";

const LIMIT = 6;
const STATUS = { placed: "New", preparing: "Preparing", ready: "Ready", completed: "Completed", cancelled: "Cancelled" };
const NO_EMAIL = "@phone.shoku"; // the made-up address of a guest who only gave a number (lib/otp.js)

export function cleanQuery(raw) {
  const q = String(raw ?? "").replace(/\p{Cc}/gu, " ").replace(/\s+/g, " ").trim();
  if (q.length < 2) throw new AppError("Type at least two letters.");
  if (q.length > 120) throw new AppError("That is too long to search for.");
  return q;
}

// To the database % and _ mean "anything", so they are escaped: "50%" finds 50%.
const literal = (q) => q.replace(/[\\%_]/g, "\\$&");
const like = (step, q, ...fields) => fields.map((f) => ({ [f]: { [step]: literal(q), mode: "insensitive" } }));

// Four or more digits, however they are spaced, may be part of a phone number.
const phonePart = (q) => { const digits = q.replace(/[\s()+-]/g, ""); return /^\d{4,15}$/.test(digits) ? digits.replace(/^0/, "") : null; };

// The exact text first, then what starts with it, then what contains it. Asks again only
// while there is room left.
async function ranked(model, { where, ...rest }, match) {
  const rows = [];
  for (const step of ["equals", "startsWith", "contains"]) {
    if (rows.length === LIMIT) break;
    const found = await model.findMany({ ...rest, where: { AND: [where, { OR: match(step) }, { id: { notIn: rows.map((r) => r.id) } }] }, take: LIMIT - rows.length });
    rows.push(...found);
  }
  return rows;
}

const line = (...parts) => parts.filter(Boolean).join(" · ");
const to = (path, q) => `${path}?q=${encodeURIComponent(q)}`;

// Where to look. `cap` is the right someone needs before a place is even asked; `here`
// limits it to the outlets they work at.
const PLACES = [
  {
    id: "orders", label: "Orders", cap: "orders.view",
    async find({ db, tenantId, here, q }) {
      const phone = phonePart(q);
      const rows = await ranked(db.order, {
        where: { tenantId, ...here }, orderBy: { createdAt: "desc" },
        select: { id: true, orderNo: true, invoiceNo: true, status: true, voidedAt: true, tableLabel: true, createdAt: true, branch: { select: { name: true } } },
      }, (step) => [
        ...like(step, q, "orderNo", "invoiceNo", "tableLabel"),
        ...(step === "equals" && /^\d{2,6}$/.test(q) ? [{ orderNo: { endsWith: `-${q.padStart(4, "0")}` } }] : []), // "42" is order MAIN-0042
        ...(step === "contains" && phone ? [{ user: { role: "customer", phone: { contains: phone } } }] : []),
      ]);
      return rows.map((o) => {
        const number = o.orderNo || o.invoiceNo || o.id.slice(-6).toUpperCase();
        return { id: o.id, title: `Order ${number}`, note: line(o.voidedAt ? "Voided" : STATUS[o.status] || o.status, o.tableLabel, o.branch?.name, stamp(o.createdAt)), href: `/admin/orders/all?order=${o.id}` };
      });
    },
  },
  {
    id: "menu", label: "Menu", cap: "menu.view",
    async find({ db, tenantId, role, q }) {
      const rows = await ranked(db.item, {
        where: { tenantId }, orderBy: [{ live: "desc" }, { name: "asc" }], select: { id: true, name: true, price: true, pricePaise: true, live: true },
      }, (step) => like(step, q, "name"));
      const path = can(role, "menu.write") ? "/admin/menu" : "/admin/menu/availability";
      return rows.map((i) => ({ id: i.id, title: i.name, note: line(formatPaise(i.pricePaise ?? i.price * 100), !i.live && "Not on the menu"), href: to(path, i.name) }));
    },
  },
  {
    id: "tables", label: "Tables", cap: "floor.layout",
    async find({ db, tenantId, here, q }) {
      const rows = await ranked(db.table, {
        where: { tenantId, ...here }, orderBy: { label: "asc" }, select: { id: true, label: true, zone: true, active: true, branchId: true, branch: { select: { name: true } } },
      }, (step) => like(step, q, "label"));
      return rows.map((t) => ({ id: t.id, title: `Table ${t.label}`, note: line(t.zone, t.branch?.name, !t.active && "Out of use"), href: `${to("/admin/tables", t.label)}${t.branchId ? `&branchId=${t.branchId}` : ""}` }));
    },
  },
  {
    id: "customers", label: "Customers", cap: "customers.view",
    async find({ db, tenantId, here, q }) {
      const phone = phonePart(q), madeUp = { email: { endsWith: NO_EMAIL } };
      const rows = await ranked(db.user, {
        where: { tenantId, role: "customer", ...(here.branchId && { orders: { some: here } }) }, orderBy: { name: "asc" }, select: { id: true, name: true, phone: true, email: true },
      }, (step) => [
        ...like(step, q, "name"), { AND: [...like(step, q, "email"), { NOT: madeUp }] }, ...(step === "contains" && phone ? [{ phone: { contains: phone } }] : []),
      ]);
      return rows.map((u) => {
        const reach = u.phone || (u.email.endsWith(NO_EMAIL) ? "" : u.email);
        return { id: u.id, title: u.name || reach || "Guest", note: u.name ? reach : "", href: `/admin/customers?open=${u.id}` };
      });
    },
  },
  {
    id: "team", label: "Team", cap: "staff.view",
    async find({ db, tenantId, gate, here, q }) {
      const mine = here.branchId ? { OR: [{ id: gate.staff.id }, { role: { in: ["manager", "cashier"] }, branches: { some: here } }] } : {};
      const rows = await ranked(db.user, {
        where: { tenantId, role: { in: ["owner", "manager", "cashier", "admin", "staff"] }, ...mine }, orderBy: { name: "asc" }, select: { id: true, name: true, email: true, role: true, staffStatus: true },
      }, (step) => like(step, q, "name", "email"));
      return rows.map((u) => ({ id: u.id, title: u.name || u.email, note: line(roleLabel(u.role), u.staffStatus !== "active" && STATUS_LABEL[u.staffStatus]), href: to("/admin/staff", u.name || u.email) }));
    },
  },
];

const pages = (role, pos, q) => ({
  id: "pages", label: "Pages",
  items: cafeNav({ role, pos }).flatMap((g) => g.items.map((i) => ({ id: i.href, title: i.label, note: g.group, href: i.href })))
    .filter((i) => i.title.toLowerCase().includes(q.toLowerCase())).slice(0, LIMIT),
});

// Every place answers for itself: when one fails, the others still show and the failure is
// told instead of looking like "no match".
export async function searchCafe(gate, raw, { pos = false, db = prisma } = {}) {
  const q = cleanQuery(raw), role = gate.staff.role;
  const ask = { db, gate, role, q, tenantId: gate.tenantId, here: gate.branchIds === null ? {} : { branchId: { in: gate.branchIds } } };
  const groups = await Promise.all(PLACES.filter((p) => can(role, p.cap)).map(async ({ id, label, find }) => {
    try { return { id, label, items: await find(ask) }; }
    catch (e) { console.error(`[search] ${id}`, e); return { id, label, items: [], failed: true }; }
  }));
  return { groups: [...groups, pages(role, pos, q)] };
}
