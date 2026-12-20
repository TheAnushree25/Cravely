import { prisma } from "@/lib/db";

// Guests watching an order get told when it changes. However many phones look at the same
// order, the database is asked once every two seconds, for one small row.
const EVERY = 2000;
const MOST = 500; // orders watched at the same time by one copy of the app
const watched = new Map();

const stampOf = (order) => `${order.version}:${order.etaUpdatedAt ? new Date(order.etaUpdatedAt).getTime() : 0}`;

async function look(orderId) {
  const w = watched.get(orderId);
  if (!w) return;
  try {
    const row = await prisma.order.findUnique({ where: { id: orderId }, select: { version: true, etaUpdatedAt: true } });
    const stamp = row ? stampOf(row) : "gone";
    if (stamp !== w.stamp) {
      w.stamp = stamp;
      for (const tell of [...w.listeners]) tell();
    }
  } catch { /* the database is away for a moment: look again next time */ }
  if (watched.get(orderId) === w) w.timer = setTimeout(look, EVERY, orderId);
}

// → a function that stops watching, or null when there are too many already.
export function watchOrder(order, tell) {
  let w = watched.get(order.id);
  if (!w) {
    if (watched.size >= MOST) return null;
    w = { listeners: new Set(), stamp: stampOf(order), timer: setTimeout(look, EVERY, order.id) };
    watched.set(order.id, w);
  } else if (w.stamp !== stampOf(order)) setTimeout(tell, 0);
  w.listeners.add(tell);
  return () => {
    w.listeners.delete(tell);
    if (w.listeners.size || watched.get(order.id) !== w) return;
    clearTimeout(w.timer);
    watched.delete(order.id);
  };
}
