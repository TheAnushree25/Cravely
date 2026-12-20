// Arrival range from prep, lanes, queue and table handoff. Fake-clock friendly.

export function estimateTicket({ now = new Date(), lanesFreeAt, prepMinutes, fulfilment = "dinein", handoffMins = 2, uncertaintyMins = 2, overrideUntil, overrideHighAt }) {
  if (overrideUntil && overrideHighAt && new Date(overrideUntil) > now) {
    const high = new Date(overrideHighAt);
    const low = new Date(Math.max(now.getTime(), high.getTime() - uncertaintyMins * 60_000));
    return { etaLowAt: low, etaHighAt: high, source: "override" };
  }
  const lanes = (lanesFreeAt || []).map((d) => new Date(d).getTime());
  if (!lanes.length) lanes.push(now.getTime());
  lanes.sort((a, b) => a - b);
  const start = Math.max(now.getTime(), lanes[0]);
  const ready = start + prepMinutes * 60_000;
  const arrive = ready + (fulfilment === "dinein" ? handoffMins * 60_000 : 0);
  const low = new Date(Math.max(now.getTime(), arrive - uncertaintyMins * 60_000));
  const high = new Date(arrive + uncertaintyMins * 60_000);
  return { etaLowAt: low, etaHighAt: high, readyAt: new Date(ready), source: "queue" };
}

export function allocateLanes({ now = new Date(), hands = 1, active = [], waiting = [] }) {
  const n = Math.max(1, hands);
  const lanes = Array.from({ length: n }, () => now.getTime());
  for (const ticket of active) {
    const i = lanes.indexOf(Math.min(...lanes));
    lanes[i] += Math.max(0, ticket.remainingMins) * 60_000;
  }
  const out = [];
  for (const ticket of waiting) {
    const units = [...(ticket.units || [ticket.prepMins || 8])].sort((a, b) => b - a);
    let finish = now.getTime();
    for (const mins of units) {
      const i = lanes.indexOf(Math.min(...lanes));
      lanes[i] += mins * 60_000;
      finish = Math.max(finish, lanes[i]);
    }
    out.push({ id: ticket.id, readyAt: new Date(finish) });
  }
  return { lanes: lanes.map((t) => new Date(t)), tickets: out };
}

// In-progress work occupies capacity before the paid FIFO queue.
// Preserve time already spent on each active ticket across recalculations.
export function projectQueue(orders, branch, now = new Date()) {
  const units = (order) => order.items.flatMap(line =>
    Array.from({ length: line.qty }, () => (line.prepSecondsSnapshot || (line.item?.prepMins || 8) * 60) / 60)
  );
  const hands = Math.max(1, branch.hands || 1);
  const preparing = orders.filter(o => o.status === "preparing").map(o => {
    const elapsed = Math.max(0, (now - new Date(o.preparingAt || now)) / 60000);
    const { lanes } = allocateLanes({ now, hands, waiting: [{ units: units(o) }] });
    return { id: o.id, units: lanes.map(end => Math.max(0, (end - now) / 60000 - elapsed)).filter(Boolean) };
  });
  const waiting = orders.filter(o => o.status === "placed").map(o => ({ id: o.id, units: units(o) }));
  const { tickets } = allocateLanes({ now, hands, waiting: [...preparing, ...waiting] });
  const finish = new Map(tickets.map(t => [t.id, t.readyAt]));
  return orders.map(o => {
    const ready = o.status === "ready";
    const base = ready ? new Date(o.readyAt || now) : now;
    const range = estimateTicket({
      now: base, lanesFreeAt: [finish.get(o.id) || base], prepMinutes: 0,
      fulfilment: o.fulfilment, handoffMins: branch.handoffMins ?? 2,
      uncertaintyMins: branch.etaUncertaintyMins ?? 2,
      overrideUntil: ready ? null : o.etaOverrideUntil, overrideHighAt: o.etaHighAt,
    });
    return { order: o, range };
  });
}
