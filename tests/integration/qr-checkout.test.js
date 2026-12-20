import { afterAll, expect, it } from "vitest";
import { makeFixtures } from "./fixtures";
import { bindDevice } from "@/modules/tables/binding";
import { getOrCreateCart, patchCart } from "@/modules/orders/cart";
import { quoteCart } from "@/modules/orders/quote";
import { placeOrder } from "@/modules/orders/place";
import { collectPayment } from "@/modules/payments/service";
import { advanceOrder, board } from "@/modules/kitchen/service";

const { prisma, a: tenant, a1, a2, tA, owner } = await makeFixtures();
afterAll(() => prisma.$disconnect());
const gate = { tenantId: tenant.id, branchIds: [a1.id], staff: owner };

it("denies a board outside staff scope", async () => {
  await expect(board(gate, a2.id)).rejects.toMatchObject({ status: 404 });
});

it("preserves the note, commits once, projects two drinks and updates on handoff", async () => {
  const tenantId = tenant.id, branchId = a1.id;
  await prisma.branch.update({ where: { id: branchId }, data: { hands: 1 } });
  const categoryId = tenantId + "-drinks", itemId = tenantId + "-tea";
  await prisma.category.create({ data: { id: categoryId, label: "Drinks", tenantId } });
  await prisma.item.create({ data: { id: itemId, categoryId, name: "Tea", price: 100, img: "", desc: "", tenantId, prepMins: 8 } });
  const { binding } = await bindDevice({ tenant, code: tA.qrCode });
  const actor = await prisma.user.create({ data: { tenantId, email: tenantId+"@test.app", password: "x", guest: true } });
  const load = () => getOrCreateCart({ tenantId, branchId, deviceKey: tenantId });
  async function order(note) {
    await patchCart({ tenant, cart: await load(), op: "add", line: { itemId, qty: 1 } });
    const cart = await load();
    expect(cart.note).toBe("");
    const stale = await quoteCart({ tenant, cart, binding });
    await patchCart({ tenant, cart, op: "note", line: { note }, expectedVersion: cart.version });
    const args = { tenant, actor, binding, cart: await load(), guest: true, payment: "counter" };
    await expect(placeOrder({ ...args, quoteId: stale.quoteId })).rejects.toMatchObject({ status: 409 });
    const { quoteId } = await quoteCart(args);
    const [one, two] = await Promise.all([placeOrder({ ...args, quoteId }), placeOrder({ ...args, quoteId })]);
    expect(one.order.id).toBe(two.order.id);
    expect(one.order.kitchenNote).toBe(note);
    const orderId = one.order.id;
    await collectPayment({ gate, orderId, method: "upi" });
    return prisma.order.findUnique({ where: { id: orderId } });
  }
  const first = await order("No sugar");
  const second = await order("Extra hot");
  expect(second.etaHighAt - first.etaHighAt).toBeGreaterThan(7.9 * 60000);
  expect(first.paymentMethod).toBe("upi");
  for (const to of ["preparing", "ready"]) await advanceOrder({ gate, orderId: first.id, to });
  const ready = await prisma.order.findUnique({ where: { id: first.id } });
  expect(ready.promisedAt).toEqual(first.promisedAt);
  expect(ready.etaHighAt < first.etaHighAt).toBe(true);
  expect(await prisma.order.count({ where: { tenantId } })).toBe(2);
}, 20000);
