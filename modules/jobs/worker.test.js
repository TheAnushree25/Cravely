import { describe, it, expect, vi } from "vitest";
import { dispatch, MAX_ATTEMPTS, workBatch } from "./worker.mjs";

describe("outbox delivery", () => {
  it("keeps an unsupported job retryable and reports the failure", async () => {
    const db = {
      outboxEvent: {
        findFirst: vi.fn().mockResolvedValueOnce({ id: "job", type: "unsupported", attempts: 0 }),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
    };
    expect(await workBatch(db)).toEqual({ claimed: 1, completed: 0, failed: 1 });
    expect(db.outboxEvent.updateMany.mock.calls[1][0].data).toMatchObject({ leaseUntil: null, lastError: "Unsupported job type" });
    expect(db.outboxEvent.updateMany.mock.calls[1][0].data.failedAt).toBeUndefined();
  });
  it("sets a job aside after the last try", async () => {
    const updateMany = vi.fn().mockResolvedValue({ count: 1 });
    const db = { outboxEvent: { updateMany, findFirst: vi.fn().mockResolvedValueOnce({ id: "job", type: "unsupported", attempts: MAX_ATTEMPTS - 1 }) } };
    await workBatch(db);
    expect(db.outboxEvent.findFirst.mock.calls[0][0].where.failedAt).toBe(null);
    expect(updateMany.mock.calls[1][0].data.failedAt).toBeInstanceOf(Date);
  });
  it("refreshes the branch without contacting a user who opted out", async () => {
    const db = {
      order: { findFirst: async () => ({ branchId: "branch", paymentStatus: "paid", tenant: { waTriggers: true }, user: { waOptIn: false } }) },
      branch: { update: vi.fn() },
    };
    await dispatch(db, { tenantId: "cafe", type: "order.notify", payload: JSON.stringify({ orderId: "order", notifyBuyer: true }) });
    expect(db.branch.update).toHaveBeenCalledOnce();
  });
});
