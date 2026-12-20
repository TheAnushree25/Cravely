import { prisma } from "@/lib/db";
import { staffBranch } from "@/modules/access/guard";
import { addDays, dowOf, isDateStr, todayIst } from "@/modules/shared/time";
import { firstSales, guestsWhoReturned, itemsSold, ordersByHour, peopleSeated, salesByChannel, salesByMethod, salesByOutlet, salesOverTime, salesSummary } from "./metrics";
import { change, CHANNELS, fillSteps, METHODS, percentOf, periodOf, stepsOf, WEEKDAYS, hourLabel } from "./periods";

// The answers behind the overview, the analytics page and the outlet comparison. `gate` is the
// signed-in person (see requireStaff): they only ever get the outlets they work at.

const NOTHING = { orders: 0, salesPaise: 0, averagePaise: null };
const WEEK = 7 * 86_400_000, TOP = 5;
const OPEN = ["placed", "preparing", "ready"];
const UNPAID_MINUTES = 30;

const ask = async (gate, branchId, { from, to }) => ({
  tenantId: gate.tenantId, from, to, branchIds: branchId ? [(await staffBranch(gate, branchId)).id] : gate.branchIds,
});
const amounts = (map, pick = (f) => f.salesPaise) => new Map([...map].map(([key, f]) => [key, pick(f)]));
const item = ({ id, name, img, qty, salesPaise }) => ({ id, name, img, qty, salesPaise });
const returned = (row) => ({ guests: row?.guests || 0, percent: percentOf(row?.again || 0, row?.guests || 0) });

// One day, next to the same weekday a week earlier: a café's Saturday says little about its Friday.
export async function overview(gate, { branchId, day } = {}, now = new Date()) {
  const today = todayIst(now), date = isDateStr(day) && day < today ? day : today;
  const period = periodOf({ range: "own", first: date, last: date }, now), steps = stepsOf(period);
  const q = await ask(gate, branchId, period), weekBefore = { ...q, from: new Date(q.from - WEEK), to: new Date(q.to - WEEK) };
  const [sales, before, hours, first, items, live] = await Promise.all([
    salesSummary(q), salesSummary(weekBefore), salesOverTime(q, steps.seconds), firstSales(q), itemsSold(q), date === today ? rightNow(q, now) : null,
  ]);
  const values = fillSteps(period, steps, amounts(hours), first.get(null));
  // A usual café day, longer when something was sold outside it.
  const from = Math.min(7, ...hours.keys()), to = Math.max(22, ...hours.keys());
  return {
    day: date, today: date === today, sales, before, live,
    hours: steps.labels.map((label, i) => ({ label, salesPaise: values[i], orders: hours.get(i)?.orders || 0 })).slice(from, to + 1),
    best: items.slice(0, TOP).map(item),
  };
}

// What is going on at this moment, and what is waiting for a person.
async function rightNow({ tenantId, branchIds }, now) {
  const here = { tenantId, ...(branchIds && { branchId: { in: branchIds } }) };
  const open = { ...here, status: { in: OPEN } };
  const table = { ...here, active: true };
  const [orders, tables, busy, unpaid, cancelled, strays, out, feedback] = await Promise.all([
    prisma.order.count({ where: open }),
    prisma.table.count({ where: table }),
    prisma.table.count({ where: { ...table, OR: [{ orders: { some: { status: { in: OPEN } } } }, { allotments: { some: { visit: { leftAt: null } } } }] } }),
    prisma.order.count({ where: { ...open, payment: "counter", paymentStatus: { not: "paid" }, createdAt: { lt: new Date(now.getTime() - UNPAID_MINUTES * 60_000) } } }),
    prisma.order.count({ where: { ...here, refundState: { in: ["due", "under_review"] } } }),
    prisma.paymentAttempt.count({ where: { status: "refund_due", order: here } }), // came too late, twice, or with the wrong amount
    prisma.branchItem.findMany({
      where: {
        branch: { tenantId, archived: false, ...(branchIds && { id: { in: branchIds } }) }, item: { live: true },
        listed: true, available: false, OR: [{ backAt: null }, { backAt: { gt: now } }],
      },
      select: { item: { select: { id: true, name: true } } }, orderBy: { updatedAt: "desc" },
    }),
    prisma.feedback.count({ where: { ...here, repliedAt: null, comment: { not: "" } } }),
  ]);
  const soldOut = [...new Map(out.map((r) => [r.item.id, r.item.name])).values()];
  return {
    orders, tables: tables ? { busy, all: tables } : null,
    todo: { unpaid, refunds: cancelled + strays, feedback, soldOut: { count: soldOut.length, names: soldOut.slice(0, 3) } },
  };
}

export async function analytics(gate, fields = {}, now = new Date()) {
  const period = periodOf(fields, now), steps = stepsOf(period);
  const q = await ask(gate, fields.branchId, period), b = { ...q, ...period.before };
  const [sales, before, back, backBefore, over, overBefore, first, items, channels, methods, hours, menu] = await Promise.all([
    salesSummary(q), salesSummary(b), guestsWhoReturned(q), guestsWhoReturned(b), salesOverTime(q, steps.seconds), salesOverTime(b, steps.seconds),
    firstSales(q), itemsSold(q), salesByChannel(q), salesByMethod(q), ordersByHour(q),
    prisma.item.findMany({
      where: { tenantId: gate.tenantId, live: true, ...(q.branchIds?.length === 1 && { branchItems: { none: { branchId: q.branchIds[0], listed: false } } }) },
      select: { id: true, name: true, img: true },
    }),
  ]);
  const best = items.slice(0, TOP).map(item), top = new Set(best.map((i) => i.id)), known = new Map(items.map((i) => [i.id, item(i)]));
  const least = menu.filter((i) => !top.has(i.id)).map((i) => ({ qty: 0, salesPaise: 0, ...known.get(i.id), ...i }))
    .sort((x, y) => x.qty - y.qty || x.salesPaise - y.salesPaise || x.name.localeCompare(y.name)).slice(0, TOP);
  return {
    period: { first: period.first, last: period.last, days: period.days, running: period.running, unit: steps.unit },
    sales, before, returned: returned(back.get(null)), returnedBefore: returned(backBefore.get(null)),
    over: {
      labels: steps.labels,
      now: fillSteps(period, steps, amounts(over), first.get(null)),
      before: before.orders ? fillSteps(period.before, steps, amounts(overBefore), first.get(null)) : null,
    },
    best, least,
    channels: CHANNELS.map(([id, label]) => ({ id, label, ...(channels.get(id) || NOTHING) })),
    methods: METHODS.filter(([id]) => id !== "other" || methods.has(id)).map(([id, label]) => ({ id, label, ...(methods.get(id) || NOTHING) })),
    busy: period.days >= 7 ? busyHours(hours) : null,
  };
}

function busyHours(found) {
  const seen = [...found.keys()].map((k) => Number(k.split(":")[1]));
  const from = Math.min(8, ...seen), to = Math.max(21, ...seen);
  const hours = Array.from({ length: to - from + 1 }, (_, i) => from + i);
  return { rows: WEEKDAYS, cols: hours.map(hourLabel), values: WEEKDAYS.map((_, d) => hours.map((h) => found.get(`${d + 1}:${h}`) || 0)) };
}

// Every outlet side by side, with the sales that belong to none as a row of their own, so the
// rows always add up to the café's total.
export async function compareOutlets(gate, fields = {}, now = new Date()) {
  const period = periodOf(fields, now), steps = stepsOf(period);
  const q = await ask(gate, null, period), b = { ...q, ...period.before }, each = { perOutlet: true };
  const [branches, total, totalBefore, sales, before, back, people, over, first, items] = await Promise.all([
    prisma.branch.findMany({ where: { tenantId: gate.tenantId, ...(q.branchIds && { id: { in: q.branchIds } }) }, select: { id: true, name: true, archived: true }, orderBy: [{ sort: "asc" }, { createdAt: "asc" }] }),
    salesSummary(q), salesSummary(b), salesByOutlet(q), salesByOutlet(b), guestsWhoReturned(q, each), peopleSeated(q),
    salesOverTime(q, steps.seconds, each), firstSales(q, each), itemsSold(q, each),
  ]);
  const places = branches.filter((x) => !x.archived || sales.has(x.id) || before.has(x.id));
  if (sales.has(null) || before.has(null)) places.push({ id: null, name: "No outlet", archived: false });
  const perStep = amounts(over);
  return {
    period: { first: period.first, last: period.last, days: period.days, running: period.running, unit: steps.unit }, labels: steps.labels,
    outlets: branches.filter((x) => !x.archived).length,
    total: { ...total, change: change(total.salesPaise, totalBefore.salesPaise) },
    rows: places.map((place) => {
      const s = sales.get(place.id) || NOTHING, own = new Map(steps.labels.map((_, i) => [i, perStep.get(`${place.id}:${i}`) || 0]));
      return {
        ...place, ...s,
        share: percentOf(s.salesPaise, total.salesPaise),
        change: change(s.salesPaise, before.get(place.id)?.salesPaise || 0),
        people: people.get(place.id) ?? null,
        returned: returned(back.get(place.id)).percent,
        over: fillSteps(period, steps, own, first.get(place.id)),
        best: items.filter((i) => i.outlet === place.id).slice(0, TOP).map(item),
      };
    }),
  };
}

/* -------------------------------- Downloads -------------------------------- */
const rupees = (paise) => (paise === null ? "" : (paise / 100).toFixed(2));
const fileName = (what, { first, last }) => `${what}-${first}${last === first ? "" : `-to-${last}`}.csv`;

// One line per day, also the days without a sale.
export async function salesSheet(gate, fields = {}, now = new Date()) {
  const period = periodOf(fields, now), q = await ask(gate, fields.branchId, period);
  const found = await salesOverTime(q, 86_400);
  return {
    name: fileName("sales", period),
    rows: Array.from({ length: period.days }, (_, i) => ({ day: addDays(period.first, i), ...(found.get(i) || NOTHING) })),
    columns: [
      { label: "Date", key: "day" }, { label: "Weekday", value: (r) => WEEKDAYS[(dowOf(r.day) + 6) % 7] }, { label: "Orders", key: "orders" },
      { label: "Sales (₹)", value: (r) => rupees(r.salesPaise) }, { label: "Average order (₹)", value: (r) => rupees(r.averagePaise) },
    ],
  };
}

export async function itemsSheet(gate, fields = {}, now = new Date()) {
  const period = periodOf(fields, now);
  return {
    name: fileName("items", period),
    rows: await itemsSold(await ask(gate, fields.branchId, period)),
    columns: [{ label: "Item", key: "name" }, { label: "Sold", key: "qty" }, { label: "Sales before offers and tax (₹)", value: (r) => rupees(r.salesPaise) }],
  };
}
