// Who may do what. Plain data, so the same table drives the server's checks, the
// menu each person sees, and the tests. Anything not listed is refused.

export const STAFF_ROLES = ["owner", "manager", "cashier"];
export const ROLE_LABEL = { owner: "Owner", manager: "Manager", cashier: "Cashier", superadmin: "Platform" };

// Accounts made before managers and cashiers existed.
const OLD_ROLES = { admin: "owner", staff: "manager" };
export const normaliseRole = (role) => OLD_ROLES[role] || role;
export const isStaffRole = (role) => STAFF_ROLES.includes(normaliseRole(role));

const O = ["owner"];
const OM = ["owner", "manager"];
const ALL = ["owner", "manager", "cashier"];

export const CAPS = {
  // Floor, bookings and the kitchen
  "floor.view": ALL,
  "floor.seat": ALL,            // seat, move and clear guests; run the waiting list
  "floor.layout": OM,           // draw the plan, add and close tables
  "booking.view": ALL,
  "booking.manage": ALL,        // take phone bookings, change and cancel them
  "orders.view": ALL,
  "orders.advance": ALL,
  "orders.cancel": OM,
  "orders.collect": ALL,        // record counter payment on the original order
  "orders.refund": OM,          // note that a guest got their money back
  // Till
  "till.run": ALL,
  "till.discount": ALL,         // up to the café's limit; above it a manager's PIN is needed
  "till.discount.over": OM,
  "till.void": OM,              // a cashier can ask, with a manager's PIN
  "till.shift": ALL,
  "till.dayend": OM,
  "till.settings": O,
  // Menu
  "menu.view": ALL,
  "menu.availability": OM,
  "menu.availability.off": ALL, // anyone may mark something sold out; bringing it back is a manager's call
  "menu.write": O,
  // People
  "customers.view": OM,
  "customers.points": O,
  "customers.export": O,
  "feedback.view": OM,
  "feedback.reply": OM,
  "staff.view": OM,
  "staff.invite.cashier": OM,
  "staff.manage": O,            // invite managers, change roles
  "staff.deactivate.cashier": OM,
  // Running the café
  "dashboard.view": OM,
  "analytics.view": OM,
  "analytics.compare": O,
  "branch.view": OM,
  "branch.run": OM,             // pause orders, change hours and booking rules
  "branch.create": O,
  "branch.fiscal": O,
  "activity.view": OM,
  "search": ALL,
  "marketing": O,
  "loyalty": O,
  "brand": O,
  "settings": O,
  "subscription": O,
  "support": OM,
};

export function can(role, cap) {
  return (CAPS[cap] || []).includes(normaliseRole(role));
}

export const capsFor = (role) => Object.keys(CAPS).filter((c) => can(role, c));

/* ---------------------------- Platform team ---------------------------- */
export const PLATFORM_ROLES = ["owner", "ops", "support", "finance", "readonly"];
export const PLATFORM_ROLE_LABEL = { owner: "Owner", ops: "Operations", support: "Support", finance: "Finance", readonly: "View only" };

// "full" may change things, "read" may only look.
const PLATFORM = {
  owner:    { analytics: "full", cafes: "full", leads: "full", billing: "full", plans: "full", support: "full", announcements: "full", health: "full", users: "full", audit: "full", team: "full", settings: "full" },
  ops:      { analytics: "read", cafes: "full", leads: "full", support: "full", announcements: "full", health: "full", users: "read", audit: "read" },
  support:  { cafes: "read", support: "full", billing: "read", health: "read", users: "read", audit: "read" },
  finance:  { analytics: "read", cafes: "read", billing: "full", plans: "full", audit: "read" },
  readonly: { analytics: "read", cafes: "read", leads: "read", billing: "read", plans: "read", support: "read", announcements: "read", health: "read", users: "read", audit: "read" },
};

export const platformGrant = (role, area) => (Object.hasOwn(PLATFORM, role || "") && PLATFORM[role][area]) || "none";
export const platformCan = (role, area, write = false) => {
  const g = platformGrant(role, area);
  return write ? g === "full" : g !== "none";
};
export const platformAreas = (role) => (Object.hasOwn(PLATFORM, role || "") ? PLATFORM[role] : {});
