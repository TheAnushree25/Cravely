import { prisma } from "@/lib/db";
import { platformNav } from "@/modules/access/nav";
import { platformCan } from "@/modules/access/rules";
import { AppError, text } from "@/modules/shared/errors";
import { formatPaise } from "@/modules/shared/money";
import { INVOICE_STATE, invoiceState } from "./billingRules";
import { contact, contactMatch, findPeople, like } from "./users";

const MOST = 6;
const named = (q) => ({ OR: [{ name: like(q) }, { slug: like(q) }] });
const note = (...parts) => parts.filter(Boolean).join(" · ");
const words = (status) => { const s = String(status || "").replace(/_/g, " "); return s.charAt(0).toUpperCase() + s.slice(1); };

// Where the search looks. `area` is the right it takes, the same one its pages ask for.
const GROUPS = [
  {
    id: "cafes", label: "Cafés", area: "cafes",
    find: async (q) => (await prisma.tenant.findMany({ where: named(q), select: { id: true, name: true, slug: true, status: true }, orderBy: { name: "asc" }, take: MOST }))
      .map((c) => ({ id: c.id, title: c.name, note: note(c.slug, words(c.status)), href: `/super/cafes/${c.id}` })),
  },
  {
    id: "people", label: "People", area: "users",
    find: async (q, person) => (await findPeople(person, { q, take: MOST })).rows
      .map((u) => ({ id: u.id, title: u.name, note: note(`${u.role} at ${u.cafe.name}`, u.name === u.email ? "" : u.email || u.phone), href: `/super/users?person=${u.id}` })),
  },
  {
    id: "invoices", label: "Invoices", area: "billing",
    find: async (q) => (await prisma.platformInvoice.findMany({
      where: { OR: [{ no: like(q) }, { tenant: named(q) }] }, orderBy: { issuedAt: "desc" }, take: MOST,
      select: { id: true, no: true, status: true, dueAt: true, total: true, totalPaise: true, tenant: { select: { name: true } } },
    })).map((i) => ({ id: i.id, title: i.no, note: note(i.tenant.name, formatPaise(i.totalPaise ?? i.total * 100), INVOICE_STATE[invoiceState(i)]?.label), href: `/super/billing/invoices/${i.id}` })),
  },
  {
    id: "tickets", label: "Support", area: "support",
    find: async (q) => {
      const no = /^#?(\d{1,9})$/.exec(q);
      return (await prisma.ticket.findMany({
        where: { OR: [{ subject: like(q) }, { tenant: named(q) }, ...(no ? [{ no: Number(no[1]) }] : [])] }, orderBy: { createdAt: "desc" }, take: MOST,
        select: { id: true, no: true, subject: true, status: true, tenant: { select: { name: true } } },
      })).map((t) => ({ id: t.id, title: `#${t.no} ${t.subject}`, note: note(t.tenant.name, words(t.status)), href: `/super/support/${t.id}` }));
    },
  },
  {
    id: "leads", label: "Leads", area: "leads",
    find: async (q, person) => {
      const full = platformCan(person.role, "leads", true);
      return (await prisma.lead.findMany({
        where: { OR: [{ cafe: like(q) }, { name: like(q) }, { city: like(q) }, ...contactMatch(q, full)] }, orderBy: { updatedAt: "desc" }, take: MOST,
        select: { id: true, cafe: true, name: true, city: true, email: true, phone: true },
      })).map((l) => { const reach = contact(l, full); return { id: l.id, title: l.cafe, note: note(l.name, l.city, reach.phone || reach.email), href: `/super/leads?lead=${l.id}` }; });
    },
  },
  {
    id: "pages", label: "Pages",
    find: async (q, person) => platformNav(person.role).flatMap((g) => g.items).filter((i) => i.label.toLowerCase().includes(q.toLowerCase())).slice(0, MOST)
      .map((i) => ({ id: i.href, title: i.label, href: i.href })),
  },
];

// Only looks where this person may go. A part that breaks says so and leaves the rest alone.
export async function search(person, typed) {
  const q = text(typed, 200);
  if (q.length < 2 || q.length > 120) throw new AppError("Type 2 to 120 letters.");
  const open = GROUPS.filter((g) => !g.area || platformCan(person.role, g.area));
  const found = await Promise.allSettled(open.map((g) => g.find(q, person)));
  return {
    groups: open.map(({ id, label }, i) => {
      if (found[i].status === "fulfilled") return { id, label, items: found[i].value };
      console.error(`[search] ${id}`, found[i].reason);
      return { id, label, items: [], failed: true };
    }),
  };
}
