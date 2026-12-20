import { prisma } from "@/lib/db";
import { logActivity } from "@/modules/activity/service";
import { AppError, notFound, wholeNumber } from "@/modules/shared/errors";
import { bumpRev, withLock } from "@/modules/shared/live";
import { newQrCode } from "./codes";
import { MOST_SEATS, MOST_TABLES, nextLabels, normalizeLabel, sameLabel } from "./rules";

function seatsOf(value) {
  const seats = wholeNumber(value, { min: 1, max: MOST_SEATS });
  if (!seats) throw new AppError(`A table has 1 to ${MOST_SEATS} seats.`);
  return seats;
}

async function freeName(tx, branchId, value, id) {
  const label = normalizeLabel(value);
  if (!label) throw new AppError("Give the table a name.");
  const others = await tx.table.findMany({ where: { branchId, ...(id ? { id: { not: id } } : {}) }, select: { label: true } });
  if (others.some((t) => sameLabel(t.label, label))) throw new AppError(`There is already a table called ${label} at this outlet.`, 409);
  return label;
}

// Changes to one outlet's tables wait for each other, so a name can't be taken twice. The
// change, the ended sessions and the log entry stand or fall together.
const changing = (branchId, work) => withLock("table-layout", branchId, async (tx) => {
  const result = await work(tx);
  await bumpRev(tx, branchId);
  return result;
});

async function changeTable(gate, id, work) {
  const found = await prisma.table.findFirst({ where: { id, tenantId: gate.tenantId }, select: { branchId: true } });
  if (!found?.branchId || (gate.branchIds !== null && !gate.branchIds.includes(found.branchId))) throw notFound("That table");
  return changing(found.branchId, async (tx) => {
    const table = await tx.table.findUnique({ where: { id } });
    if (!table) throw notFound("That table");
    return work(tx, table, (action, meta = {}) => logActivity({ tx, gate, branchId: table.branchId, action, target: table.label, meta }));
  });
}

// Everybody sitting there has to scan again. Orders already placed stay as they are.
const endSessions = (tx, id) => tx.tableBinding.updateMany({ where: { tableId: id, revokedAt: null }, data: { revokedAt: new Date() } });

// One table with a name, or `count` of them called T1, T2 and so on.
export async function addTables(gate, branchId, { label, count, seats = 2 }) {
  const places = seatsOf(seats);
  const many = count === undefined ? 0 : wholeNumber(count, { min: 1, max: MOST_TABLES });
  if (many === null) throw new AppError(`Choose between 1 and ${MOST_TABLES} tables.`);
  return changing(branchId, async (tx) => {
    const taken = many ? (await tx.table.findMany({ where: { branchId }, select: { label: true } })).map((t) => t.label) : [];
    const labels = many ? nextLabels(taken, many) : [await freeName(tx, branchId, label)];
    const tables = await tx.table.createManyAndReturn({
      data: labels.map((name) => ({ tenantId: gate.tenantId, branchId, label: name, seats: places, qrCode: newQrCode(), legacyQrAllowed: false })),
      select: { id: true, label: true },
    });
    await logActivity({ tx, gate, branchId, action: "floor.layout", target: labels.length > 1 ? `${labels[0]} to ${labels.at(-1)}` : labels[0], meta: { added: labels.length } });
    return tables;
  });
}

export const updateTable = (gate, id, body) => changeTable(gate, id, async (tx, table, log) => {
  const data = {};
  if (body.label !== undefined) data.label = await freeName(tx, table.branchId, body.label, id);
  if (body.seats !== undefined) data.seats = seatsOf(body.seats);
  const serving = table.active && table.status !== "out_of_service";
  const switched = typeof body.active === "boolean" && body.active !== serving;
  if (switched) Object.assign(data, { active: body.active, status: body.active ? "open" : "out_of_service", ...(body.active ? {} : { bindingEpoch: { increment: 1 } }) });
  if (switched && !body.active) await endSessions(tx, id);
  const saved = await tx.table.update({ where: { id }, data, select: { id: true, label: true, seats: true, active: true, status: true } });
  if (saved.label !== table.label || saved.seats !== table.seats) await log("floor.layout", { name: saved.label, seats: saved.seats });
  if (switched) await log("table.status", { active: saved.active });
  return saved;
});

// The old printed code stops working at once, also the plain links from before the codes.
export const rotateTable = (gate, id) => changeTable(gate, id, async (tx, table, log) => {
  await tx.table.update({ where: { id }, data: { qrCode: newQrCode(), qrVersion: { increment: 1 }, legacyQrAllowed: false, rotatedAt: new Date(), bindingEpoch: { increment: 1 } } });
  await endSessions(tx, id);
  await log("table.rotate");
});

export const clearTable = (gate, id) => changeTable(gate, id, async (tx, table, log) => {
  await tx.table.update({ where: { id }, data: { bindingEpoch: { increment: 1 } } });
  await endSessions(tx, id);
  await log("floor.clear");
});

// Only a table nobody has ever used, like one added by mistake. Otherwise its orders would
// lose their table.
export const removeTable = (gate, id) => changeTable(gate, id, async (tx, table, log) => {
  const used = (await tx.order.count({ where: { tableId: id } })) + (await tx.allotment.count({ where: { tableId: id } }));
  if (used) throw new AppError(`${table.label} has past orders, so it stays in your records. Take it out of service instead.`, 409);
  await tx.tableBinding.deleteMany({ where: { tableId: id } });
  await tx.table.delete({ where: { id } });
  await log("floor.layout", { removed: true });
});
