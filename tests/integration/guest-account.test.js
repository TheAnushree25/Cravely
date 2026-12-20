import { afterAll, describe, expect, it } from "vitest";
import { makeFixtures } from "./fixtures";
import { caffeineToday } from "@/modules/customers/caffeine";
import { saveProfile } from "@/modules/customers/profile";
import { getOrCreateCart, patchCart } from "@/modules/orders/cart";
import { historyFilters, orderHistory } from "@/modules/orders/history";
import { commitReorder, previewReorder } from "@/modules/orders/reorder";

const { prisma, a: cafe, b: other, a1, b1 } = await makeFixtures();
afterAll(() => prisma.$disconnect());

const tenantId = cafe.id, branchId = a1.id;
const category = await prisma.category.create({ data: { id: `${tenantId}-c`, label: "Drinks", tenantId } });
const item = (name, more) => prisma.item.create({ data: { id: crypto.randomUUID(), tenantId, categoryId: category.id, name, price: 100, img: "", desc: "", ...more } });
const [tea, mug] = [await item("Tea"), await item("Mug", { type: "merch", stockQty: 5, price: 450 })];
const person = (where = tenantId) => prisma.user.create({ data: { tenantId: where, name: "Asha", email: `${crypto.randomUUID()}@test.app`, password: "x" } });
const order = (userId, { items = [], ...more } = {}) => prisma.order.create({ data: {
  tenantId, userId, branchId, subtotal: 100, tax: 5, reward: 0, total: 105, paymentStatus: "paid", paidAt: more.createdAt || new Date(), status: "completed", ...more,
  items: { create: items.map(({ of, ...l }) => ({ itemId: of.id, name: of.name, unit: of.price, qty: 1, ...l })) },
} });
const bagsOf = (deviceKey) => async (bag) => getOrCreateCart({ tenantId, branchId, deviceKey, bag });

describe("the two bags of one phone", () => {
  it("never touch each other", async () => {
    const bag = bagsOf(crypto.randomUUID());
    await patchCart({ tenant: cafe, cart: await bag("food"), op: "add", line: { itemId: tea.id, qty: 2 } });
    await expect(patchCart({ tenant: cafe, cart: await bag("food"), op: "add", line: { itemId: mug.id, qty: 1 } })).rejects.toMatchObject({ status: 409 });
    await patchCart({ tenant: cafe, cart: await bag("shop"), op: "add", line: { itemId: mug.id, qty: 1 } });
    await patchCart({ tenant: cafe, cart: await bag("shop"), op: "clear" });
    expect([(await bag("food")).lines.length, (await bag("shop")).lines.length]).toEqual([1, 0]);
  });
});

describe("order again", () => {
  async function regular() {
    const { id: userId } = await person();
    const past = await order(userId, { items: [{ of: tea, qty: 2 }, { of: mug }], discountCode: "OLD", tableLabel: "T7" });
    const deviceKey = crypto.randomUUID();
    const input = { tenant: cafe, branch: a1, userId, orderId: past.id, deviceKey, replace: false };
    return { input, bag: bagsOf(deviceKey) };
  }
  it("changes nothing until the guest agrees, then happens once", async () => {
    const { input, bag } = await regular();
    const { confirmation, lines } = await previewReorder(input);
    expect(lines).toMatchObject([{ qty: 2, bag: "food" }, { qty: 1, bag: "shop" }]);
    expect((await bag("food")).lines).toEqual([]);
    const [one, two] = await Promise.all([commitReorder({ ...input, confirmation }), commitReorder({ ...input, confirmation })]);
    expect(one).toEqual(two);
    expect((await bag("food")).lines).toMatchObject([{ itemId: tea.id, qty: 2 }]);
    expect((await bag("shop")).lines).toMatchObject([{ itemId: mug.id, qty: 1 }]);
  });
  it("asks again when the bag or a price moved meanwhile", async () => {
    const { input, bag } = await regular();
    const { confirmation } = await previewReorder(input);
    await patchCart({ tenant: cafe, cart: await bag("food"), op: "add", line: { itemId: tea.id, qty: 1 } });
    const refused = await commitReorder({ ...input, confirmation }).catch((e) => e);
    expect({ ...refused }).toMatchObject({ status: 409, extra: { code: "REVIEW_REQUIRED", preview: { inBag: 1 } } });
    await prisma.item.update({ where: { id: tea.id }, data: { price: 120 } });
    await expect(commitReorder({ ...input, confirmation: refused.extra.preview.confirmation })).rejects.toMatchObject({ status: 409 });
    await prisma.item.update({ where: { id: tea.id }, data: { price: 100 } });
    expect((await bag("food")).lines).toMatchObject([{ qty: 1 }]);
  });
  it("empties the bag first only when asked to", async () => {
    const { input, bag } = await regular();
    await patchCart({ tenant: cafe, cart: await bag("food"), op: "add", line: { itemId: tea.id, qty: 1 } });
    const { confirmation } = await previewReorder({ ...input, replace: true });
    await commitReorder({ ...input, replace: true, confirmation });
    expect((await bag("food")).lines).toMatchObject([{ qty: 2 }]);
  });
  it("is not possible with the order of somebody else", async () => {
    const { input } = await regular();
    await expect(previewReorder({ ...input, userId: (await person()).id })).rejects.toMatchObject({ status: 404 });
    await expect(previewReorder({ ...input, tenant: other, branch: b1 })).rejects.toMatchObject({ status: 404 });
  });
});

describe("the list of orders", () => {
  const ask = (userId, fields = {}, take) => orderHistory({ tenantId, userId, filters: historyFilters((k) => fields[k]), take });
  it("goes through every order once, also those of the same moment", async () => {
    const { id } = await person();
    const at = new Date("2026-11-30T20:00:00Z"); // already December in India
    for (let i = 0; i < 5; i++) await order(id, { createdAt: at });
    const seen = [];
    let cursor;
    do {
      const page = await ask(id, { cursor }, 2);
      seen.push(...page.orders.map((o) => o.id));
      cursor = page.next;
    } while (cursor);
    expect([seen.length, new Set(seen).size]).toEqual([5, 5]);
    expect([(await ask(id, { month: "2026-12" })).orders.length, (await ask(id, { month: "2026-11" })).orders.length]).toEqual([5, 0]);
  });
  it("searches for exactly what was typed, in the guest's own orders", async () => {
    const [{ id }, stranger] = [await person(), await person()];
    const sale = await item("50% dark cocoa");
    await order(id, { items: [{ of: sale }], tableLabel: "T7", fulfilment: "dinein" });
    await order(id, { items: [{ of: tea }], status: "cancelled" });
    await order(stranger.id, { items: [{ of: sale }] });
    const found = async (fields) => (await ask(id, fields)).orders.length;
    expect([await found({ q: "50%" }), await found({ q: "%" }), await found({ q: "_" }), await found({ q: "DARK" })]).toEqual([1, 1, 0, 1]);
    expect([await found({ kind: "dinein" }), await found({ status: "cancelled" }), await found({ status: "nonsense" })]).toEqual([1, 1, 2]);
  });
});

describe("the account", () => {
  it("refuses an edit made from an old copy and shows the new one", async () => {
    const { id: userId } = await person();
    expect(await saveProfile({ tenantId, userId, body: { name: "Asha R", profileRev: 0, points: 500 } })).toMatchObject({ name: "Asha R", points: 0, profileRev: 1 });
    await expect(saveProfile({ tenantId, userId, body: { name: "Old", profileRev: 0 } })).rejects.toEqual(expect.objectContaining({ status: 409, extra: { profile: expect.objectContaining({ name: "Asha R", profileRev: 1 }) } }));
  });
  it("counts only what was paid and kept on this day in India", async () => {
    const { id: userId } = await person();
    const now = new Date("2026-12-20T20:00:00Z"); // 1:30 in the night of the 21st
    const cup = (createdAt, more) => order(userId, { createdAt, items: [{ of: tea, caffeine: 50 }], ...more });
    await cup(new Date("2026-12-20T19:00:00Z"));
    await cup(new Date("2026-12-20T18:00:00Z")); // still the 20th
    await cup(new Date("2026-12-20T19:10:00Z"), { status: "cancelled" });
    await cup(new Date("2026-12-20T19:20:00Z"), { paymentStatus: "pending", paidAt: null });
    expect(await caffeineToday({ tenantId, userId, now })).toMatchObject({ mg: 50, partial: false });
    await cup(new Date("2026-12-20T19:30:00Z"), { items: [{ of: tea }] });
    expect(await caffeineToday({ tenantId, userId, now })).toMatchObject({ mg: 50, partial: true });
  });
});
