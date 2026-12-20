import { describe, expect, it, vi } from "vitest";
import { googleGuest } from "./google";

const cafe = { id: "t1", status: "active" };
const dbWith = (row) => ({
  user: {
    findFirst: vi.fn(async () => row),
    create: vi.fn(async ({ data }) => ({ id: "new", sessionEpoch: 0, ...data })),
    update: vi.fn(async ({ data }) => ({ ...row, ...data })),
  },
});

describe("signing in with Google", () => {
  it("makes a guest account for a new person", async () => {
    const db = dbWith(null);
    const { user } = await googleGuest({ db, cafe, email: "Riya@Gmail.com", name: "Riya", verified: true });
    expect(user).toMatchObject({ email: "riya@gmail.com", role: "customer", tenantId: "t1" });
  });
  it("needs an address Google has checked", async () => {
    for (const verified of [false, undefined, "true"]) expect(await googleGuest({ db: dbWith(null), cafe, email: "a@b.in", verified })).toEqual({ refused: "unverified" });
  });
  it("never opens a staff account", async () => {
    const db = dbWith({ id: "s", role: "manager", password: "x", emailVerifiedAt: new Date() });
    expect(await googleGuest({ db, cafe, email: "m@cafe.in", verified: true })).toEqual({ refused: "staff" });
    expect(db.user.update).not.toHaveBeenCalled();
  });
  it("needs a café that is open for business", async () => {
    expect(await googleGuest({ db: dbWith(null), cafe: null, email: "a@b.in", verified: true })).toEqual({ refused: "cafe" });
    expect(await googleGuest({ db: dbWith(null), cafe: { id: "t", status: "suspended" }, email: "a@b.in", verified: true })).toEqual({ refused: "cafe" });
  });
  it("shuts out a password someone else may have set on the address", async () => {
    const db = dbWith({ id: "u", role: "customer", password: "hash", emailVerifiedAt: null });
    await googleGuest({ db, cafe, email: "a@b.in", verified: true });
    expect(db.user.update.mock.calls[0][0].data).toMatchObject({ password: "", sessionEpoch: { increment: 1 } });
  });
  it("leaves a known guest alone the next time", async () => {
    const db = dbWith({ id: "u", role: "customer", password: "", emailVerifiedAt: new Date() });
    expect((await googleGuest({ db, cafe, email: "a@b.in", verified: true })).user.id).toBe("u");
    expect(db.user.update).not.toHaveBeenCalled();
  });
});
