import { can, platformCan } from "./rules";

// The menus of both consoles. Every entry names the right it needs, the same one the page's
// own data asks for, so nobody is shown a page that would only refuse them.
// `pos` entries appear when the café has the till add-on. A group's `short` name and `icon` make
// its tile in the side rail.
const CAFE = [
  { group: "Today", short: "Today", icon: "home", items: [
    { href: "/admin", label: "Overview", icon: "home", cap: "dashboard.view" },
    { href: "/admin/orders", label: "Live orders", icon: "orders", cap: "orders.view" },
    { href: "/admin/kot", label: "Kitchen", icon: "kitchen", cap: "orders.advance" },
    { href: "/admin/pos", label: "Till", icon: "till", cap: "till.run", pos: true },
    { href: "/admin/pos/shift", label: "Shift", icon: "clock", cap: "till.shift", pos: true },
    { href: "/admin/pos/day-end", label: "Day close", icon: "cash", cap: "till.dayend", pos: true },
    { href: "/admin/orders/all", label: "Past orders", icon: "list", cap: "orders.view" },
  ] },
  { group: "Menu & tables", short: "Menu", icon: "menu", items: [
    { href: "/admin/menu", label: "Menu", icon: "menu", cap: "menu.write" },
    { href: "/admin/menu/availability", label: "Sold out", icon: "switch", cap: "menu.availability.off" },
    { href: "/admin/tables", label: "Tables & QR", icon: "qr", cap: "floor.layout" },
  ] },
  { group: "Guests", short: "Guests", icon: "people", items: [
    { href: "/admin/customers", label: "Customers", icon: "people", cap: "customers.view" },
    { href: "/admin/feedback", label: "Feedback", icon: "star", cap: "feedback.view" },
    { href: "/admin/loyalty", label: "Loyalty", icon: "gift", cap: "loyalty" },
    { href: "/admin/discounts", label: "Offers", icon: "tag", cap: "marketing" },
    { href: "/admin/marketing", label: "WhatsApp", icon: "send", cap: "marketing" },
    { href: "/admin/shares", label: "Shared posts", icon: "camera", cap: "marketing" },
    { href: "/admin/banners", label: "Banners", icon: "picture", cap: "marketing" },
  ] },
  { group: "Business", short: "Business", icon: "chart", items: [
    { href: "/admin/analytics", label: "Analytics", icon: "chart", cap: "analytics.view" },
    { href: "/admin/analytics/branches", label: "Compare outlets", icon: "compare", cap: "analytics.compare" },
    { href: "/admin/branches", label: "Outlets", icon: "store", cap: "branch.view" },
    { href: "/admin/staff", label: "Team", icon: "team", cap: "staff.view" },
    { href: "/admin/audit", label: "Activity", icon: "history", cap: "activity.view" },
  ] },
  { group: "Set up", short: "Set up", icon: "settings", items: [
    { href: "/admin/branding", label: "Branding", icon: "palette", cap: "brand" },
    { href: "/admin/settings", label: "Settings", icon: "settings", cap: "settings" },
    { href: "/admin/pos/settings", label: "Till & tax", icon: "receipt", cap: "till.dayend", pos: true },
    { href: "/admin/subscription", label: "Your plan", icon: "card", cap: "subscription", always: true },
    { href: "/admin/support", label: "Support", icon: "help", cap: "support", always: true },
  ] },
];

const PLATFORM = [
  { group: "Overview", short: "Overview", icon: "home", items: [
    { href: "/super", label: "Dashboard", icon: "home" },
    { href: "/super/analytics", label: "Analytics", icon: "chart", area: "analytics" },
  ] },
  { group: "Customers", short: "Cafés", icon: "store", items: [
    { href: "/super/cafes", label: "Cafés", icon: "store", area: "cafes" },
    { href: "/super/leads", label: "Leads", icon: "inbox", area: "leads" },
    { href: "/super/users", label: "People", icon: "people", area: "users" },
  ] },
  { group: "Money", short: "Money", icon: "cash", items: [
    { href: "/super/billing", label: "Billing", icon: "receipt", area: "billing" },
    { href: "/super/plans", label: "Plans", icon: "card", area: "plans" },
  ] },
  { group: "Care", short: "Care", icon: "help", items: [
    { href: "/super/support", label: "Support", icon: "help", area: "support" },
    { href: "/super/announcements", label: "Announcements", icon: "megaphone", area: "announcements" },
    { href: "/super/health", label: "Health", icon: "pulse", area: "health" },
  ] },
  { group: "Platform", short: "Platform", icon: "settings", items: [
    { href: "/super/team", label: "Team", icon: "team", area: "team" },
    { href: "/super/audit", label: "Audit log", icon: "history", area: "audit" },
    { href: "/super/settings", label: "Settings", icon: "settings", area: "settings" },
    { href: "/pitch", label: "Pitch deck", icon: "picture", area: "settings" },
    { href: "/research", label: "Research", icon: "book", area: "settings" },
    { href: "/guide", label: "Guide", icon: "book" },
  ] },
];

const keep = (groups, wanted) => groups.map((g) => ({ ...g, items: g.items.filter(wanted) })).filter((g) => g.items.length);

export const cafeNav = ({ role, pos = false, suspended = false }) =>
  keep(CAFE, (i) => can(role, i.cap) && (!i.pos || pos) && (!suspended || i.always));

export const platformNav = (role) => keep(PLATFORM, (i) => !i.area || platformCan(role, i.area));

// Where someone starts after signing in.
export function cafeHome({ role, pos = false, suspended = false }) {
  if (suspended) return can(role, "subscription") ? "/admin/subscription" : "/admin/support";
  if (can(role, "dashboard.view")) return "/admin";
  return pos && can(role, "till.run") ? "/admin/pos" : "/admin/orders";
}

// The entry a page belongs to: the longest address that contains it.
export function currentItem(groups, path) {
  const all = groups.flatMap((g) => g.items).filter((i) => path === i.href || path.startsWith(`${i.href}/`));
  return all.sort((a, b) => b.href.length - a.href.length)[0]?.href || null;
}
