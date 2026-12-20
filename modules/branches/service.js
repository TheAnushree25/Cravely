import { prisma } from "@/lib/db";
import { can } from "@/modules/access/rules";
import { logActivity } from "@/modules/activity/service";
import { AppError, notFound, text, wholeNumber } from "@/modules/shared/errors";
import { bumpRev, withLock } from "@/modules/shared/live";
import { addMinutes } from "@/modules/shared/time";
import { cleanPrint } from "./print";
import { outletSettings } from "./queries";
import { archiveProblem, BRANCH_STATUSES, branchState, checkGstin, checkPause, checkPhone, cleanHours, hoursProblem, LIVE_ORDERS, stale, suggestCode } from "./rules";

// Every café has at least one outlet. Two first visitors at once get the same one.
export async function ensureDefaultBranch(tenantId, tx = prisma) {
  const existing = await tx.branch.findFirst({ where: { tenantId, archived: false }, orderBy: { createdAt: "asc" } });
  if (existing) return existing;
  if (await tx.branch.count({ where: { tenantId } })) throw new AppError("No outlet is available right now.", 409);
  const tenant = await tx.tenant.findUnique({ where: { id: tenantId } });
  return tx.branch.upsert({
    where: { tenantId_code: { tenantId, code: "MAIN" } }, update: {},
    create: { tenantId, name: tenant?.storeName || tenant?.name || "Main", code: "MAIN", address: tenant?.address || "" },
  });
}

// An outlet this person may change. One they don't work at simply isn't there.
async function target(tx, gate, id, archived = false) {
  const branch = (gate.branchIds === null || gate.branchIds.includes(id)) && (await tx.branch.findFirst({ where: { id, tenantId: gate.tenantId, archived } }));
  if (!branch) throw notFound("That outlet");
  return branch;
}

// Adding and archiving wait for each other, so a name isn't taken twice and the last outlet stays.
const changingOutlets = (gate, work) => withLock("outlets", gate.tenantId, work);

async function checkName(tx, gate, name, id) {
  const others = await tx.branch.findMany({ where: { tenantId: gate.tenantId, archived: false, ...(id ? { id: { not: id } } : {}) }, select: { name: true } });
  if (others.some((b) => b.name.trim().toLowerCase() === name.toLowerCase())) throw new AppError(`You already have an outlet called ${name}.`, 409);
}

function valid(checked) {
  if (!checked.ok) throw new AppError(checked.error);
  return checked.value;
}

function outletName(value) {
  const name = text(value, 80);
  if (!name) throw new AppError("Give the outlet a name.");
  return name;
}

// A new outlet starts closed: nobody can order there before its hours and tables are set.
export async function createBranch(gate, body) {
  const name = outletName(body.name);
  const details = { phone: valid(checkPhone(body.phone)), address: text(body.address, 240) };
  const wanted = text(body.code, 12).toUpperCase();
  if (wanted && !/^[A-Z0-9]{2,6}$/.test(wanted)) throw new AppError("A short code has 2 to 6 letters or digits, like IND.");
  return changingOutlets(gate, async (tx) => {
    await checkName(tx, gate, name);
    const taken = (await tx.branch.findMany({ where: { tenantId: gate.tenantId }, select: { code: true } })).map((b) => b.code);
    if (taken.includes(wanted)) throw new AppError(`Another outlet already uses the short code ${wanted}.`, 409);
    const branch = await tx.branch.create({ data: { tenantId: gate.tenantId, name, code: wanted || suggestCode(name, taken), ...details, status: "closed" } });
    await logActivity({ tx, gate, branchId: branch.id, action: "branch.create", target: name });
    return { id: branch.id, name };
  });
}

// A pause ends after so many `minutes`, counted on our own clock, or at `pausedUntil`.
export async function setBranchStatus(gate, id, { status, minutes, pausedUntil }) {
  if (!BRANCH_STATUSES.includes(status)) throw new AppError("Choose open, paused or closed.");
  const now = new Date();
  const until = status === "paused" ? valid(checkPause(minutes === undefined ? pausedUntil : addMinutes(now, Number(minutes)), now)) : null;
  return prisma.$transaction(async (tx) => {
    const before = await target(tx, gate, id);
    const branch = await tx.branch.update({ where: { id }, data: { status, pausedUntil: until, rev: { increment: 1 } } });
    await logActivity({ tx, gate, branchId: id, action: "branch.status", target: branch.name, meta: { from: before.status, to: status, until } });
    return { status: branch.status, pausedUntil: branch.pausedUntil, state: branchState(branch) };
  });
}

function cleanOutlet(gate, body) {
  const data = {};
  if (body.name !== undefined) data.name = outletName(body.name);
  if (body.phone !== undefined) data.phone = valid(checkPhone(body.phone));
  if (body.address !== undefined) data.address = text(body.address, 240);
  for (const key of ["dineInOn", "pickupOn", "enforceHours"]) if (typeof body[key] === "boolean") data[key] = body[key];
  if (body.hours !== undefined) {
    const wrong = hoursProblem(body.hours);
    if (wrong) throw new AppError(wrong);
    data.hours = JSON.stringify(cleanHours(body.hours));
  }
  for (const [key, min, max, what] of [["hands", 1, 20, "Orders made side by side"], ["handoffMins", 0, 30, "Minutes to the table"]]) {
    if (body[key] === undefined) continue;
    data[key] = wholeNumber(body[key], { min, max });
    if (data[key] === null) throw new AppError(`${what} is a whole number from ${min} to ${max}.`);
  }
  if (body.print !== undefined) data.printPrefs = JSON.stringify(cleanPrint(body.print));
  if (body.gstin !== undefined) {
    if (!can(gate.staff.role, "branch.fiscal")) throw new AppError("Only the owner can change tax details.", 403);
    data.gstin = valid(checkGstin(body.gstin)) || null;
  }
  return data;
}

export async function updateBranch(gate, id, { rev, ...body }) {
  const data = cleanOutlet(gate, body);
  return changingOutlets(gate, async (tx) => {
    const before = await target(tx, gate, id);
    if (data.name) await checkName(tx, gate, data.name, id);
    const saved = await tx.branch.updateMany({
      where: { id, settingsRev: wholeNumber(rev, { fallback: -1 }) }, data: { ...data, settingsRev: { increment: 1 }, rev: { increment: 1 } },
    });
    if (!saved.count) throw stale();
    const branch = await tx.branch.findUnique({ where: { id } });
    const changed = Object.keys(data).filter((key) => before[key] !== branch[key]);
    const ordinary = changed.filter((key) => key !== "gstin");
    if (ordinary.length) await logActivity({ tx, gate, branchId: id, action: "branch.update", target: branch.name, meta: { changed: ordinary } });
    if (changed.includes("gstin")) await logActivity({ tx, gate, branchId: id, action: "branch.fiscal", target: branch.name, meta: { changed: ["gstin"] } });
    return outletSettings(branch);
  });
}

// Taking an order and opening the till both lock the outlet's row first. Taking that lock
// before counting means neither can slip in between the count and the archiving.
export const archiveBranch = (gate, id) => changingOutlets(gate, async (tx) => {
  const branch = await target(tx, gate, id);
  await bumpRev(tx, id);
  const problem = archiveProblem({
    orders: await tx.order.count({ where: { branchId: id, status: { in: LIVE_ORDERS } } }),
    shifts: await tx.tillShift.count({ where: { branchId: id, closedAt: null } }),
    others: await tx.branch.count({ where: { tenantId: gate.tenantId, archived: false, id: { not: id } } }),
  });
  if (problem) throw new AppError(problem, 409);
  await tx.branch.update({ where: { id }, data: { archived: true, status: "closed", pausedUntil: null, settingsRev: { increment: 1 } } });
  await logActivity({ tx, gate, branchId: id, action: "branch.archive", target: branch.name });
});

// It comes back closed, so nobody can order before the owner has looked at it.
export const restoreBranch = (gate, id) => changingOutlets(gate, async (tx) => {
  const branch = await target(tx, gate, id, true);
  await checkName(tx, gate, branch.name, id);
  await tx.branch.update({ where: { id }, data: { archived: false, status: "closed", settingsRev: { increment: 1 }, rev: { increment: 1 } } });
  await logActivity({ tx, gate, branchId: id, action: "branch.restore", target: branch.name });
});
