import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { makeFixtures } from "./fixtures";

// The visitor: their café's address, their cookies, and who they are signed in as.
const visitor = vi.hoisted(() => ({ cafe: null, diner: null, jar: {} }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name) => (visitor.jar[name] ? { value: visitor.jar[name] } : undefined), set: (name, value) => { visitor.jar[name] = value; } }),
  headers: async () => new Headers(),
}));
vi.mock("@/lib/tenant", () => ({ getCurrentTenant: async () => visitor.cafe, getHostTenant: async () => visitor.cafe }));
vi.mock("@/modules/access/guard", () => ({ currentDiner: async () => visitor.diner }));

const { authorizeOrder, issueGrant } = await import("@/modules/tracking/access");
const { GET: receiptFile } = await import("@/app/api/orders/[id]/receipt/download/route");
const { POST: sendFeedback } = await import("@/app/api/feedback/route");
const { submitShare } = await import("@/modules/customers/shares");

const { prisma, a: cafe, b: other, a1, tA } = await makeFixtures();
afterAll(() => prisma.$disconnect());
beforeEach(() => Object.assign(visitor, { cafe, diner: null, jar: {} }));

const DAY = 86_400_000;
const person = (tenantId = cafe.id, name = "Asha") => prisma.user.create({ data: { tenantId, name, email: `${crypto.randomUUID()}@test.app`, password: "x" } });
const asha = await person();
const order = (more) => prisma.order.create({ data: {
  tenantId: cafe.id, userId: asha.id, branchId: a1.id, tableId: tA.id, tableLabel: "T7", orderNo: `N${crypto.randomUUID().slice(0, 6)}`,
  subtotal: 200, tax: 10, reward: 0, total: 210, payment: "counter", paymentStatus: "pending", status: "placed", ...more,
} });
const holding = (secret) => { visitor.jar = { atlas_grant: secret }; };
const open = (id, purpose) => authorizeOrder({ tenantId: visitor.cafe.id, orderId: id, userId: visitor.diner?.id, purpose });
const file = (id) => receiptFile(new Request(`http://cafe.test/api/orders/${id}/receipt/download`), { params: Promise.resolve({ id }) });
const rate = (body) => sendFeedback(new Request("http://cafe.test/api/feedback", {
  method: "POST", headers: { "content-type": "application/json", origin: "http://cafe.test", host: "cafe.test", "x-forwarded-for": visitor.address || "10.1.1.1" }, body: JSON.stringify(body),
}));

describe("an order opened without signing in", () => {
  it("opens only for what the phone was given", async () => {
    const { id } = await order();
    holding(await issueGrant({ tenantId: cafe.id, orderId: id, purpose: "track", secret: `s-${id}` }));
    expect((await open(id, "track")).id).toBe(id);
    expect(await open(id, "receipt")).toBeNull();
    expect((await file(id)).status).toBe(404);
    expect((await rate({ orderId: id, rating: 5 })).status).toBe(404);
  });
  it("closes when the time is up or the café takes it back", async () => {
    const { id } = await order();
    holding(await issueGrant({ tenantId: cafe.id, orderId: id, purpose: "receipt", secret: `s-${id}`, hours: 1 }));
    expect((await file(id)).status).toBe(200);
    await prisma.orderGrant.updateMany({ where: { orderId: id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    expect((await file(id)).status).toBe(404);
    await prisma.orderGrant.updateMany({ where: { orderId: id }, data: { expiresAt: new Date(Date.now() + DAY), revokedAt: new Date() } });
    expect((await file(id)).status).toBe(404);
  });
  it("is not there for another guest or at another café", async () => {
    const { id } = await order();
    visitor.diner = await person();
    expect((await file(id)).status).toBe(404);
    visitor.diner = asha;
    expect((await file(id)).status).toBe(200);
    visitor.cafe = other;
    expect((await file(id)).status).toBe(404);
  });
});

describe("the receipt file", () => {
  it("is a PDF that isn't kept anywhere", async () => {
    visitor.diner = asha;
    const res = await file((await order({ paymentStatus: "paid", paidAt: new Date(), paymentMethod: "upi" })).id);
    expect(res.headers.get("content-type")).toBe("application/pdf");
    expect(res.headers.get("cache-control")).toMatch(/no-store/);
    expect(Buffer.from(await res.arrayBuffer()).subarray(0, 5).toString()).toBe("%PDF-");
  });
});

describe("feedback", () => {
  it("takes outlet and guest from the order and keeps the first answer", async () => {
    const { id } = await order({ status: "completed" });
    visitor.diner = asha;
    const [one, two] = await Promise.all([rate({ orderId: id, rating: 4, comment: "Lovely", branchId: "x", userId: "y", name: "Z" }), rate({ orderId: id, rating: 1 })]);
    expect([one.status, two.status]).toEqual([200, 200]);
    const kept = await prisma.feedback.findMany({ where: { orderId: id } });
    expect(kept).toMatchObject([{ tenantId: cafe.id, branchId: a1.id, userId: asha.id, name: "Asha" }]);
    const again = await (await rate({ orderId: id, rating: 2 })).json();
    expect(again).toMatchObject({ repeat: true, feedback: { rating: kept[0].rating } });
  });
  it("wants a whole rating from 1 to 5 and a short comment", async () => {
    visitor.diner = asha;
    const { id } = await order();
    for (const body of [{ rating: 0 }, { rating: 6 }, { rating: 4.5 }, { rating: "5" }, { rating: 5, comment: "a".repeat(251) }]) {
      expect((await rate({ orderId: id, ...body })).status).toBe(400);
    }
    expect((await rate({ orderId: id, rating: 5, comment: "a".repeat(250) })).status).toBe(200);
  });
  it("also works without an order, a few times an hour", async () => {
    visitor.address = `10.9.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
    const answers = [];
    for (let i = 0; i < 4; i++) answers.push((await rate({ rating: 5 })).status);
    expect(answers).toEqual([200, 200, 200, 429]);
    expect(await prisma.feedback.count({ where: { tenantId: cafe.id, orderId: null, userId: null } })).toBe(3);
  });
});

describe("shared posts", () => {
  const send = (user, url, more) => submitShare({ tenant: cafe, userId: user.id, url, ...more });
  const link = () => `https://www.instagram.com/p/${crypto.randomUUID()}`;

  it("takes one in any 24 hours, also from two phones at once", async () => {
    const guest = await person();
    const results = await Promise.allSettled([send(guest, link()), send(guest, link())]);
    expect(results.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(results.find((r) => r.status === "rejected").reason).toMatchObject({ status: 429 });
    const mine = { where: { userId: guest.id } };
    await prisma.socialPost.updateMany({ ...mine, data: { createdAt: new Date(Date.now() - DAY + 60_000) } });
    await expect(send(guest, link())).rejects.toMatchObject({ status: 429 });
    await prisma.socialPost.updateMany({ ...mine, data: { createdAt: new Date(Date.now() - DAY - 1000) } });
    expect(await send(guest, link())).toMatchObject({ status: "pending", site: "instagram.com", points: 0 });
  });
  it("answers a link that was sent before with that post, and only to the one who sent it", async () => {
    const [guest, stranger] = [await person(), await person()];
    const url = link();
    const first = await send(guest, url);
    expect(await send(guest, url)).toMatchObject({ id: first.id, repeat: true });
    await expect(send(stranger, url)).rejects.toMatchObject({ status: 409 });
  });
  it("refuses an order of somebody else and anything that isn't a web address", async () => {
    const guest = await person();
    await expect(send(guest, link(), { orderId: (await order()).id })).rejects.toMatchObject({ status: 404 });
    for (const url of ["", "instagram", "http://instagram.com/p/1", "javascript:alert(1)", "https://user:pass@site.com/x", "https://localhost/x"]) {
      await expect(send(guest, url)).rejects.toMatchObject({ status: 400 });
    }
  });
});
