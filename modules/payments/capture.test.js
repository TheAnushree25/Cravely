import { it, expect, afterEach, vi } from "vitest";

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.resetModules(); });

it("only accepts a captured INR payment for this gateway order", async () => {
  vi.stubEnv("RAZORPAY_KEY_ID", "test");
  vi.stubEnv("RAZORPAY_KEY_SECRET", "test");
  const { readCapturedPayment } = await import("@/lib/payments");
  const valid = { id: "payment", order_id: "order", amount: 42000, currency: "INR", status: "captured" };
  for (const changed of [{ status: "authorized" }, { currency: "USD" }, { id: "other" }, { order_id: "other" }, { amount: null }, {}]) {
    vi.stubGlobal("fetch", async () => Response.json({ ...valid, ...changed }));
    expect(await readCapturedPayment("payment", "order")).toEqual(Object.keys(changed).length ? null : valid);
  }
});
