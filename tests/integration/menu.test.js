import { afterAll, describe, expect, it } from "vitest";
import { makeFixtures } from "./fixtures";
import { availabilityBoard, setAvailability, sweepAvailability } from "@/modules/menu/availability";
import { addBanner, listBanners, removeBanner, shownBanners, updateBanner } from "@/modules/menu/banners";
import { branchCatalogue } from "@/modules/menu/catalogue";
import { addCategory, orderCategories, removeCategory, renameCategory } from "@/modules/menu/categories";
import { suggestCopy } from "@/modules/menu/copy";
import { commitPreview, createPreview } from "@/modules/menu/import";
import { createItem, getItem, listItems, removeItem, updateItem } from "@/modules/menu/items";
import { getOrCreateCart, patchCart, serializeCart } from "@/modules/orders/cart";

const { prisma, a, b, a1, a2, b1, owner, cashier } = await makeFixtures();
afterAll(() => prisma.$disconnect());

const gate = (id, name, role, branchIds = null, tenantId = a.id) => ({ tenantId, staff: { id, name, email: "", role }, branchIds });
const boss = gate(owner.id, "Owner", "owner");
const lead = gate(owner.id, "Meera", "manager", [a1.id]);
const till = gate(cashier.id, "Cashier", "cashier", [a1.id]);
const other = gate("x", "Beta", "owner", null, b.id);

const hot = await addCategory(boss, { label: "Hot coffee" });
const theirs = await addCategory(other, { label: "Hot coffee" });
const make = async (name, over) => (await createItem(boss, { name, price: 200, categoryId: hot.id, ...over })).id;
const at = async (id, branch = a1) => (await branchCatalogue({ tenantId: a.id, branchId: branch.id, itemId: id }))[0];
const row = (id, branch = a1) => prisma.branchItem.findUnique({ where: { branchId_itemId: { branchId: branch.id, itemId: id } } });
const revision = async (branch) => (await prisma.branch.findUnique({ where: { id: branch.id } })).rev;
const refused = (status, message = /./) => expect.objectContaining({ status, message: expect.stringMatching(message) });
const save = async (id, change, who = boss) => updateItem(who, id, { rev: (await getItem(who, id)).rev, ...change });

describe("items", () => {
  it("start without a rating, whatever the request says", async () => {
    const id = await make("Latte", { rating: 5, reviews: 99, tenantId: b.id, pricePaise: 1 });
    expect(await prisma.item.findUnique({ where: { id } })).toMatchObject({ tenantId: a.id, rating: 0, reviews: 0, price: 200, pricePaise: 20000, live: true });
  });
  it("never land in a category of another café", async () => {
    await expect(make("Stray", { categoryId: theirs.id })).rejects.toEqual(refused(404));
    const id = await make("Mocha");
    await expect(save(id, { categoryId: theirs.id })).rejects.toEqual(refused(404));
    await expect(getItem(other, id)).rejects.toEqual(refused(404));
    await expect(removeItem(other, id)).rejects.toEqual(refused(404));
    expect(await prisma.item.count({ where: { name: "Stray" } })).toBe(0);
  });
  it("refuse a save over somebody else's, but let sales of a shop item through", async () => {
    const id = await make("Mug", { type: "merch", stockQty: "10" });
    const mine = await getItem(boss, id), yours = await getItem(boss, id);
    await prisma.item.update({ where: { id }, data: { stockQty: 7 } }); // the till sold three
    await updateItem(boss, id, { rev: mine.rev, price: "250", stockQty: "12", stockSeen: 10 });
    expect(await prisma.item.findUnique({ where: { id } })).toMatchObject({ price: 250, stockQty: 9 });
    await expect(updateItem(boss, id, { rev: yours.rev, price: "199" })).rejects.toEqual(refused(409, /Somebody else/));
  });
  it("that are hidden can't be reached by anybody who kept the address", async () => {
    const id = await make("Old special");
    await save(id, { live: false });
    expect(await at(id)).toBeUndefined();
    expect((await availabilityBoard(boss, a1.id)).items.some((i) => i.id === id)).toBe(false);
    await expect(setAvailability(boss, { branchId: a1.id, itemId: id, soldOut: true })).rejects.toEqual(refused(404));
    expect((await listItems(boss, { show: "hidden" })).rows).toMatchObject([{ id, state: { label: "Hidden" } }]);
  });
  it("get no suggested words when the café has switched that off", async () => {
    await prisma.tenant.update({ where: { id: a.id }, data: { aiCopyOn: false } });
    await expect(suggestCopy(boss, { name: "Latte" })).rejects.toEqual(refused(403, /switched off/));
  });
  it("that were ordered or are a reward stay, others can go", async () => {
    const sold = await make("Cortado"), gift = await make("Cookie"), spare = await make("Typo", { outlets: [{ id: a2.id, listed: false }] });
    await prisma.order.create({
      data: { tenantId: a.id, branchId: a1.id, userId: owner.id, subtotal: 200, tax: 0, reward: 0, total: 200, totalPaise: 20000, items: { create: { itemId: sold, name: "Cortado", qty: 1, unit: 200, size: "Regular" } } },
    });
    await prisma.reward.create({ data: { tenantId: a.id, title: "Free cookie", cost: 50, type: "item", itemId: gift } });
    expect((await getItem(boss, sold)).ordered).toBe(true);
    await expect(removeItem(boss, sold)).rejects.toEqual(refused(409, /past orders/));
    await expect(removeItem(boss, gift)).rejects.toEqual(refused(409, /Free cookie/));
    await removeItem(boss, spare);
    expect(await prisma.item.findUnique({ where: { id: spare } })).toBeNull();
  });
});

describe("outlets", () => {
  it("have their own prices, which stay when the normal price changes", async () => {
    const id = await make("Flat White", { sizes: [{ name: "Small", extra: "-50" }, { name: "Regular" }], outlets: [{ id: a2.id, price: "230" }] });
    expect(await row(id, a2)).toMatchObject({ priceOverride: 230, priceOverridePaise: 23000, listed: true });
    await save(id, { price: "220" });
    const [here, annex] = [await at(id), await at(id, a2)];
    expect([here.price, annex.price, annex.sizes[0].price]).toEqual([220, 230, 180]);
    await expect(save(id, { outlets: [{ id: a2.id, price: "40" }] })).rejects.toEqual(refused(400, /Alpha Annex.*smallest size/));
    await expect(save(id, { outlets: [{ id: b1.id, price: "90" }] })).rejects.toEqual(refused(404));
    await save(id, { outlets: [{ id: a2.id, price: "220" }] }); // the normal price again is no price of its own
    expect(await row(id, a2)).toMatchObject({ priceOverride: null, priceOverridePaise: null });
  });
  it("that don't sell an item don't show it and refuse orders for it", async () => {
    const id = await make("Affogato", { outlets: [{ id: a2.id, listed: false }] });
    expect([!!(await at(id)), !!(await at(id, a2))]).toEqual([true, false]);
    const order = async (branch) => {
      const cart = await getOrCreateCart({ tenantId: a.id, branchId: branch.id, deviceKey: "phone" });
      return patchCart({ tenant: a, cart, op: "add", line: { itemId: id, qty: 1 } });
    };
    await order(a1);
    await expect(order(a2)).rejects.toThrow(/not available/);
    await save(id, { outlets: [{ id: a1.id, listed: false }] }); // it is already in a bag at the first outlet
    const bag = await getOrCreateCart({ tenantId: a.id, branchId: a1.id, deviceKey: "phone" });
    expect(await serializeCart(a, bag)).toMatchObject({ lines: [{ available: false }] });
    await expect(setAvailability(boss, { branchId: a2.id, itemId: id, soldOut: true })).rejects.toEqual(refused(404));
    expect((await listItems(boss, { q: "affogato" })).rows).toMatchObject([{ state: { label: "Not sold" } }]);
    expect((await listItems(boss, { q: "affogato", show: "live", branchId: a2.id })).total).toBe(0);
  });
});

describe("sold out", () => {
  const find = async (who, id) => (await availabilityBoard(who, a1.id)).items.find((i) => i.id === id);

  it("can be said by everybody, but only a manager or the owner brings it back", async () => {
    const id = await make("Croissant"), before = await revision(a1);
    expect(await setAvailability(till, { branchId: a1.id, itemId: id, soldOut: true })).toMatchObject({ soldOut: true, by: "Cashier", backAt: null, mayTime: true });
    expect((await at(id)).available).toBe(false);
    expect((await at(id, a2)).available).toBe(true);
    expect(await revision(a1)).toBeGreaterThan(before);
    const seen = (await find(till, id)).seen;
    expect((await setAvailability(lead, { branchId: a1.id, itemId: id, soldOut: true })).seen.toISOString()).toBe(seen.toISOString()); // saying it twice changes nothing
    await expect(setAvailability(till, { branchId: a1.id, itemId: id, soldOut: false, seen })).rejects.toEqual(refused(403));
    await expect(setAvailability(till, { branchId: a2.id, itemId: id, soldOut: true })).rejects.toEqual(refused(404));
    await expect(setAvailability(other, { branchId: a1.id, itemId: id, soldOut: true })).rejects.toEqual(refused(404));
    expect(await setAvailability(lead, { branchId: a1.id, itemId: id, soldOut: false, seen })).toMatchObject({ soldOut: false });
    expect((await at(id)).available).toBe(true);
  });
  it("isn't lifted by somebody looking at an older state", async () => {
    const id = await make("Muffin");
    const first = await setAvailability(till, { branchId: a1.id, itemId: id, soldOut: true });
    await setAvailability(lead, { branchId: a1.id, itemId: id, soldOut: true, back: "2h", seen: first.seen });
    await expect(setAvailability(boss, { branchId: a1.id, itemId: id, soldOut: false, seen: first.seen })).rejects.toEqual(refused(409));
    await expect(setAvailability(till, { branchId: a1.id, itemId: id, soldOut: true, back: "1h", seen: (await find(till, id)).seen })).rejects.toEqual(refused(403));
    expect((await row(id)).available).toBe(false);
  });
  it("ends by itself when its time is over", async () => {
    await sweepAvailability({ db: prisma }); // whatever an earlier run left behind
    const id = await make("Scone"), twoHoursAgo = new Date(Date.now() - 7_200_000);
    await setAvailability(till, { branchId: a1.id, itemId: id, soldOut: true, back: "1h" }, twoHoursAgo);
    const before = await revision(a1);
    expect(await sweepAvailability({ db: prisma })).toBe("1 item back on sale");
    expect(await row(id)).toMatchObject({ available: true, backAt: null, updatedBy: null });
    expect(await revision(a1)).toBe(before + 1);
    expect(await sweepAvailability({ db: prisma })).toBeUndefined();
    const log = await prisma.activityLog.findMany({ where: { tenantId: a.id, target: "Scone", action: "menu.availability" }, orderBy: { createdAt: "asc" } });
    expect(log.map((l) => [l.actorName, JSON.parse(l.meta).available])).toEqual([["Cashier", false], ["System", true]]);
  });
  it("is not undone when somebody said it again while the sweep was running", async () => {
    const id = await make("Bagel");
    const first = await setAvailability(till, { branchId: a1.id, itemId: id, soldOut: true, back: "1h" }, new Date(Date.now() - 7_200_000));
    const slow = {
      $transaction: (...args) => prisma.$transaction(...args),
      branchItem: { findMany: async (q) => { const due = await prisma.branchItem.findMany(q); await setAvailability(lead, { branchId: a1.id, itemId: id, soldOut: true, seen: first.seen }); return due; } },
    };
    expect(await sweepAvailability({ db: slow })).toBeUndefined();
    expect(await row(id)).toMatchObject({ available: false, backAt: null, updatedBy: owner.id });
  });
});

describe("importing a menu", () => {
  const csv = "Name,Category,Price,Description\nFilter Coffee,South Indian,60,Strong and sweet\nIdli,South Indian,80,\nLatte,Hot coffee,210,\nVada,South Indian,free,";

  it("shows what will happen and then does exactly that, once", async () => {
    const before = await prisma.item.count({ where: { tenantId: a.id } });
    const seen = await createPreview(boss, { csv, branchIds: [a1.id] });
    expect(seen).toMatchObject({ add: 2, update: 1, skip: 0, problems: [{ row: 5 }] });
    expect(await prisma.item.count({ where: { tenantId: a.id } })).toBe(before);
    await expect(commitPreview(gate("someone", "Else", "owner"), { id: seen.id })).rejects.toEqual(refused(404));

    const twice = await Promise.all([commitPreview(boss, { id: seen.id }), commitPreview(boss, { id: seen.id })]);
    expect(twice).toEqual([{ created: 2, updated: 1, skipped: 0, problems: 1 }, { created: 2, updated: 1, skipped: 0, problems: 1 }]);
    expect(await prisma.item.count({ where: { tenantId: a.id } })).toBe(before + 2);
    expect(await prisma.activityLog.count({ where: { tenantId: a.id, action: "menu.import" } })).toBe(1);

    const coffee = await prisma.item.findFirst({ where: { tenantId: a.id, name: "Filter Coffee" } });
    expect(coffee).toMatchObject({ price: 60, pricePaise: 6000, rating: 0, desc: "Strong and sweet" });
    expect([!!(await at(coffee.id)), !!(await at(coffee.id, a2))]).toEqual([true, false]); // only at the chosen outlet
    expect(await prisma.item.findFirst({ where: { tenantId: a.id, name: "Latte" } })).toMatchObject({ price: 210, pricePaise: 21000, categoryId: hot.id });
  });
  it("can leave items alone that are there already", async () => {
    const seen = await createPreview(boss, { csv, again: "skip" });
    expect(seen).toMatchObject({ add: 0, update: 0, skip: 3 });
    await expect(commitPreview(boss, { id: seen.id })).rejects.toEqual(refused(409, /nothing to import/));
  });
  it("saves nothing at all when something goes wrong on the way", async () => {
    const closing = await prisma.branch.create({ data: { tenantId: a.id, name: "Pop-up", code: "POP" } });
    const seen = await createPreview(boss, { csv: "Name,Category,Price\nPongal,Breakfast,120", branchIds: [closing.id] });
    await prisma.branch.update({ where: { id: closing.id }, data: { archived: true } });
    await expect(commitPreview(boss, { id: seen.id })).rejects.toEqual(refused(404));
    expect(await prisma.category.count({ where: { tenantId: a.id, label: "Breakfast" } })).toBe(0);
    await expect(createPreview(boss, { csv, branchIds: [b1.id] })).rejects.toEqual(refused(404));
  });
});

describe("categories", () => {
  it("have one name each and go only when they are empty", async () => {
    const tea = await addCategory(boss, { label: "Tea" });
    await expect(addCategory(boss, { label: " tea " })).rejects.toEqual(refused(409));
    await expect(renameCategory(boss, tea.id, { label: "HOT  COFFEE" })).rejects.toEqual(refused(409));
    await expect(renameCategory(other, tea.id, { label: "Mine" })).rejects.toEqual(refused(404));
    await expect(removeCategory(boss, hot.id)).rejects.toEqual(refused(409, /still has \d+ items/));
    const ids = (await prisma.category.findMany({ where: { tenantId: a.id }, orderBy: [{ sort: "asc" }, { label: "asc" }] })).map((c) => c.id);
    await orderCategories(boss, { order: [...ids].reverse() });
    expect((await listItems(boss, {})).categories.map((c) => c.id)).toEqual([...ids].reverse());
    await expect(orderCategories(boss, { order: ids.slice(1) })).rejects.toEqual(refused(409));
    await removeCategory(boss, tea.id);
    await expect(orderCategories(boss, { order: ids })).rejects.toEqual(refused(409)); // the list on screen is out of date
  });
});

describe("banners", () => {
  const picture = "https://images.unsplash.com/photo-1.jpg";
  it("keep their place, and guests only get the ones switched on", async () => {
    await addBanner(boss, { title: "One", imageUrl: picture });
    await addBanner(boss, { title: "Two", imageUrl: picture, link: "/shop" });
    const three = await addBanner(boss, { title: "Three", imageUrl: picture, place: 1 });
    expect((await listBanners(boss)).map((x) => x.title)).toEqual(["Three", "One", "Two"]);
    const { rev } = (await listBanners(boss))[0];
    await updateBanner(boss, three.id, { rev, active: false, place: 2 });
    expect((await shownBanners(a.id)).map((x) => [x.title, x.link])).toEqual([["One", null], ["Two", "/shop"]]);
    expect((await listBanners(boss)).map((x) => x.title)).toEqual(["One", "Three", "Two"]);
    await expect(updateBanner(boss, three.id, { rev, title: "Late" })).rejects.toEqual(refused(409));
    await expect(removeBanner(other, three.id)).rejects.toEqual(refused(404));
  });
  it("take no link that could lead a guest somewhere odd", async () => {
    for (const link of ["javascript:alert(1)", "//evil.in", "http://a.in", "/admin"]) await expect(addBanner(boss, { imageUrl: picture, link })).rejects.toEqual(refused(400, /link/));
    await expect(addBanner(boss, { title: "No picture" })).rejects.toEqual(refused(400, /picture/));
  });
});
