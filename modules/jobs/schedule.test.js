import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({ prisma: {} }));
vi.mock("@/lib/rateLimit", () => ({ sharedLimit: vi.fn(async () => ({ ok: true })) }));
vi.mock("@/modules/orders/expire", () => ({ expireUnpaidOrders: vi.fn() }));
const { sharedLimit } = await import("@/lib/rateLimit");
const { runDue } = await import("./schedule");

const fakeDb = () => ({ jobRun: { upsert: vi.fn() } });

describe("the app's own jobs", () => {
  it("runs what is due and remembers how it went", async () => {
    const db = fakeDb();
    const ran = await runDue({ db, now: new Date(), jobs: [{ name: "a", every: 1, run: async () => "did 2" }] });
    expect(ran).toEqual({ a: "did 2" });
    expect(db.jobRun.upsert.mock.calls[0][0]).toMatchObject({ where: { id: "ok:a" }, update: { ok: true, detail: "did 2" } });
  });
  it("leaves a job alone when another copy of the app has it", async () => {
    sharedLimit.mockResolvedValueOnce({ ok: false });
    const run = vi.fn();
    expect(await runDue({ db: fakeDb(), jobs: [{ name: "a", every: 1, run }] })).toEqual({});
    expect(run).not.toHaveBeenCalled();
  });
  it("carries on after one job breaks", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const db = fakeDb();
    const ran = await runDue({ db, jobs: [{ name: "bad", every: 1, run: () => { throw new Error("no database"); } }, { name: "good", every: 1, run: async () => undefined }] });
    expect(ran).toEqual({ bad: "failed", good: "ok" });
    expect(db.jobRun.upsert.mock.calls[0][0]).toMatchObject({ where: { id: "failed:bad" }, update: { ok: false, detail: "no database" } });
  });
  it("waits for the clock in India before a daily job", async () => {
    const run = vi.fn();
    const job = { name: "nudges", daily: "11:00", run };
    await runDue({ db: fakeDb(), now: new Date("2026-12-20T05:00:00Z"), jobs: [job] }); // 10:30 in India
    expect(run).not.toHaveBeenCalled();
    await runDue({ db: fakeDb(), now: new Date("2026-12-20T05:31:00Z"), jobs: [job] }); // 11:01
    expect(run).toHaveBeenCalledOnce();
  });
});
