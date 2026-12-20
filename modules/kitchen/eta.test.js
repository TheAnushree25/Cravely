import { describe, expect, it } from "vitest";
import { allocateLanes, estimateTicket, projectQueue } from "./eta";

describe("arrival estimates", () => {
  it("matches the worked example", () => {
    const now = new Date("2026-12-20T06:30:00Z"); // 12:00 IST
    const { tickets } = allocateLanes({
      now,
      hands: 2,
      active: [{ remainingMins: 4 }, { remainingMins: 8 }],
      waiting: [{ id: "latte", units: [5] }, { id: "toast", units: [3] }],
    });
    const latte = tickets.find((t) => t.id === "latte");
    const toast = tickets.find((t) => t.id === "toast");
    expect(latte.readyAt.toISOString()).toBe("2026-12-20T06:39:00.000Z");
    expect(toast.readyAt.toISOString()).toBe("2026-12-20T06:41:00.000Z");
    const window = estimateTicket({
      now,
      lanesFreeAt: [toast.readyAt],
      prepMinutes: 0,
      fulfilment: "dinein",
      handoffMins: 2,
      uncertaintyMins: 2,
    });
    expect(window.etaHighAt.toISOString()).toBe("2026-12-20T06:45:00.000Z");
  });

  it("accounts for quantities, elapsed preparation and immediate handoff", () => {
    const now = new Date("2026-12-20T06:30:00Z");
    const items = [{ qty: 2, prepSecondsSnapshot: 480 }];
    const rows = [
      { id: "waiting", status: "placed", items },
      { id: "active", status: "preparing", preparingAt: new Date(now - 120000), items },
      { id: "done", status: "ready", readyAt: now, items, etaOverrideUntil: new Date(+now + 600000), etaHighAt: new Date(+now + 600000) },
    ];
    const estimates = projectQueue(rows, { hands: 2, handoffMins: 2, etaUncertaintyMins: 0 }, now);
    expect(estimates.map(e => (e.range.etaHighAt - now) / 60000)).toEqual([16, 8, 2]);
  });

  it("does not invent a moving overdue promise", () => {
    const now = new Date("2026-12-20T07:00:00Z");
    const window = estimateTicket({ now, lanesFreeAt: [now], prepMinutes: 0, fulfilment: "pickup", uncertaintyMins: 2 });
    expect(window.etaLowAt.getTime()).toBeGreaterThanOrEqual(now.getTime());
  });
});
