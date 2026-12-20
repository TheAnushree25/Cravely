// Who may change whom in a café's team. Plain rules: the screen uses them to show only the
// buttons that will work, and the server asks them again for every change.
import { can, normaliseRole, ROLE_LABEL } from "@/modules/access/rules";

export const INVITE_HOURS = 48;
export const STATUS_LABEL = { active: "Active", invited: "Invited", on_leave: "On leave", disabled: "Deactivated" };
export const STATUSES = Object.keys(STATUS_LABEL);
export const roleLabel = (role) => ROLE_LABEL[normaliseRole(role)] || role;

// `gate` is the signed-in person (see requireStaff), `target` someone on the team with the
// outlets they work at. Returns why not, or null when it's allowed.
export function whyNot(gate, target, { self = false } = {}) {
  if (!self && target.id === gate.staff.id) return "You can't change your own account here.";
  if (self && target.id === gate.staff.id) return null;
  const role = normaliseRole(target.role);
  if (role === "owner") return "An owner's account can only be changed by Cravely support.";
  if (gate.staff.role === "owner") return null;
  if (gate.staff.role !== "manager" || role !== "cashier") return "Managers can only change cashiers.";
  if (gate.branchIds === null) return null;
  return target.branchIds.length && target.branchIds.every((id) => gate.branchIds.includes(id)) ? null : "This person also works at an outlet you don't manage.";
}

// The changes that make sense from each state.
export function nextSteps(gate, target) {
  const mine = target.id === gate.staff.id;
  if (mine) return ["pin"];
  if (whyNot(gate, target)) return [];
  const steps = [];
  if (target.status === "invited") steps.push("link", "deactivate");
  if (target.status === "active") steps.push("pin", "link", "leave", "deactivate");
  if (target.status === "on_leave") steps.push("return", "deactivate");
  if (target.status === "disabled") steps.push("reactivate");
  if (can(gate.staff.role, "staff.manage") && target.status !== "disabled") steps.push("role", "outlets");
  return steps;
}

export const STATUS_MOVES = {
  leave: { from: ["active"], to: "on_leave" },
  return: { from: ["on_leave"], to: "active" },
  deactivate: { from: ["active", "invited", "on_leave"], to: "disabled" },
};
