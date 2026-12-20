import { prisma } from "@/lib/db";
import { branchWhere } from "@/modules/access/guard";
import { ROLE_LABEL } from "@/modules/access/rules";
import { AppError } from "@/modules/shared/errors";
import { parseMap } from "@/modules/shared/json";
import { dayRange, isDateStr, istParts, todayIst } from "@/modules/shared/time";
import { ACTIONS } from "./actions";
import { detailsOf, masked, targetOf } from "./details";

const PAGE = 40, SHEET = 5000;
const newest = [{ createdAt: "desc" }, { id: "desc" }];

// Someone tied to outlets sees what happened there. Entries about the whole café have no
// outlet and are for people who run all of it.
function wanted(gate, { action, actorId, branchId, date }) {
  const day = isDateStr(date) && dayRange(date);
  return {
    tenantId: gate.tenantId, ...branchWhere(gate, branchId),
    ...(action && { action }), ...(actorId && { actorId }), ...(day && { createdAt: { gte: day.from, lt: day.to } }),
  };
}

async function readable(gate, rows) {
  const outlets = await prisma.branch.findMany({ where: { tenantId: gate.tenantId }, select: { id: true, name: true } });
  const names = new Map(outlets.map((b) => [b.id, b.name]));
  return rows.map((r) => ({
    id: r.id, at: r.createdAt, what: ACTIONS[r.action] || r.action, target: targetOf(r.target), details: detailsOf(parseMap(r.meta)),
    who: masked(r.actorName), role: ROLE_LABEL[r.actorRole] || "", outlet: names.get(r.branchId) || "",
  }));
}

// One page of the log. The first page also brings the choices for the filters: only people
// and actions this person can find something for.
export async function listActivity(gate, fields) {
  const where = wanted(gate, fields), all = wanted(gate, {});
  const [rows, people, actions] = await Promise.all([
    prisma.activityLog.findMany({ where, orderBy: newest, take: PAGE + 1, ...(fields.cursor && { cursor: { id: fields.cursor }, skip: 1 }) }),
    fields.cursor ? [] : prisma.activityLog.groupBy({ by: ["actorId"], where: { ...all, actorId: { not: null } }, _max: { actorName: true } }),
    fields.cursor ? [] : prisma.activityLog.groupBy({ by: ["action"], where: all }),
  ]);
  const page = rows.slice(0, PAGE), byName = (x, y) => x.name.localeCompare(y.name);
  return {
    rows: await readable(gate, page),
    next: rows.length > PAGE ? page.at(-1).id : null,
    people: people.map((p) => ({ id: p.actorId, name: masked(p._max.actorName) })).sort(byName),
    actions: actions.map((a) => ({ id: a.action, name: ACTIONS[a.action] || a.action })).sort(byName),
  };
}

const clockText = (at) => { const { dateStr, minutes } = istParts(at); return `${dateStr} ${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`; };

export async function activitySheet(gate, fields) {
  if (gate.staff.role !== "owner") throw new AppError("Only the owner can download the activity log.", 403);
  const found = await prisma.activityLog.findMany({ where: wanted(gate, fields), orderBy: newest, take: SHEET + 1 });
  const rows = (await readable(gate, found.slice(0, SHEET))).map((r) => ({ ...r, at: clockText(r.at) }));
  if (found.length > SHEET) rows.push({ what: `Only the newest ${SHEET.toLocaleString("en-IN")} entries fit in one file. Choose a day to get the rest.` });
  return {
    name: `activity-${isDateStr(fields.date) ? fields.date : `up-to-${todayIst()}`}.csv`, rows,
    columns: [
      { key: "at", label: "When" }, { key: "who", label: "Who" }, { key: "role", label: "Role" }, { key: "what", label: "What" },
      { key: "target", label: "About" }, { key: "details", label: "Details" }, { key: "outlet", label: "Outlet" },
    ],
  };
}
