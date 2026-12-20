// A made-up café with a full, believable day: for walking through every screen and for
// demos. Nobody in it is real.
//
//   node --env-file=.env scripts/seed-qa.mjs            makes it, or makes it again from scratch
//   node --env-file=.env scripts/seed-qa.mjs --remove   takes it away
//
// Only for a database on this computer. Everyone signs in with QA_PASSWORD ("password").
import bcrypt from "bcryptjs";
import { randomBytes } from "node:crypto";
import { PrismaClient } from "@prisma/client";

const SLUG = "marigold", host = new URL(process.env.DATABASE_URL || "http://none").hostname;
if (process.env.NODE_ENV === "production" || !["localhost", "127.0.0.1", "db"].includes(host)) { console.error("This is only for a test database on this computer."); process.exit(1); }
const prisma = new PrismaClient();

// The same numbers every time, so two walk-throughs can be compared.
let seed = 20261220;
const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
const int = (a, b) => a + Math.floor(rnd() * (b - a + 1)), pick = (list) => list[int(0, list.length - 1)];
const now = new Date(), ago = (minutes) => new Date(now - minutes * 60_000), ahead = (minutes) => ago(-minutes);
const IST = 330 * 60_000, dayStart = (back) => new Date(Math.floor((now.getTime() + IST) / 86_400_000 - back) * 86_400_000 - IST);
const photo = (id) => `https://images.unsplash.com/photo-${id}?w=700`;

const MENU = {
  Coffee: [
    ["Cappuccino", 220, "1534778101976-62847782c213", "Espresso under a thick cloud of milk foam.", 120, true],
    ["Café Latte", 240, "1572442388796-11668a67e53d", "Double espresso with silky steamed milk.", 150],
    ["Americano", 190, "1551030173-122aabc4489c", "Double espresso, topped up with hot water.", 15],
    ["Cold Brew", 260, "1461023058943-07fcbe16d735", "Steeped for eighteen hours, smooth and strong.", 10, true],
  ],
  "Iced & blended": [
    ["Mocha Ice Blended", 310, "1572490122747-3968b75cc699", "Chocolate, espresso and ice, spun until thick.", 380, true],
    ["Matcha Ice Blended", 320, "1568649929103-28ffbefaca1e", "Stone-ground matcha with cold milk.", 290],
  ],
  Tea: [
    ["Masala Chai", 120, "1571934811356-5cc061b6821f", "Assam tea simmered with ginger and cardamom.", 110, true],
    ["Iced Lemon Tea", 160, "1499638673689-79a0b5115d87", "Black tea, fresh lemon, plenty of ice.", 60],
  ],
  Food: [
    ["Butter Croissant", 170, "1555507036-ab1f4038808a", "Baked this morning, crisp outside and soft inside.", 270],
    ["Veg Pesto Sandwich", 280, "1539252554453-80ab65ce3586", "Grilled vegetables, basil pesto and mozzarella.", 410],
  ],
};
const GUESTS = ["Aarav Mehta", "Diya Sharma", "Kabir Sen", "Ananya Roy", "Rohan Iyer", "Ishita Bose", "Vihaan Kapoor", "Meera Nair", "Arjun Das", "Sara Khan", "Neel Banerjee", "Tara Pillai", "Yash Gupta", "Riya Malhotra", "Dev Chatterjee", "Nisha Rao"];
const SAID = [[5, "Order came out in six minutes. The chai is exactly how I like it."], [5, "Scanned, paid, sat back. So easy."], [4, "Lovely cappuccino, the sandwich could be warmer."], [5, "Got my free coffee with points today!"], [3, "Music was a bit loud near the window."], [5, "Best croissant in the area."]];

async function remove() {
  const cafe = await prisma.tenant.findUnique({ where: { slug: SLUG }, select: { id: true } });
  if (!cafe) return;
  const tables = await prisma.$queryRaw`select table_name as t from information_schema.columns where table_schema = current_schema() and column_name = 'tenantId'`;
  const orders = { order: { tenantId: cafe.id } };
  await prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe("set local session_replication_role = replica"); // the order of deleting doesn't matter then
    await tx.orderItem.deleteMany({ where: orders });
    await tx.ticketMessage.deleteMany({ where: { ticket: { tenantId: cafe.id } } });
    await tx.staffBranch.deleteMany({ where: { user: { tenantId: cafe.id } } });
    for (const { t } of tables) await tx.$executeRawUnsafe(`delete from "${t}" where "tenantId" = $1`, cafe.id);
    await tx.tenant.delete({ where: { id: cafe.id } });
  }, { timeout: 60_000 });
}

async function build() {
  const password = await bcrypt.hash(process.env.QA_PASSWORD || "password", 10), pinHash = await bcrypt.hash("4826", 10);
  const cafe = await prisma.tenant.create({ data: { name: "Marigold Café", storeName: "Marigold Café", slug: SLUG, status: "active", plan: "growth", posEnabled: true, aiLoyalty: true, gstin: "19ABCDE1234F1Z5", address: "14 Lake Road, Kolkata", contactPhone: "+91 98300 00000", contactEmail: "hello@marigold.test", onboardedAt: dayStart(60), createdAt: dayStart(60) } });
  const tenantId = cafe.id;
  const branch = (name, code, address) => prisma.branch.create({ data: { tenantId, name, code, address, phone: "+91 98300 00000", orderSeq: 900, invoiceSeq: 900, invoiceYear: now.getFullYear() } });
  const lake = await branch("Lake Road", "LAK", "14 Lake Road, Kolkata"), park = await branch("Park Street", "PRK", "22 Park Street, Kolkata");

  const person = (name, role, extra = {}) => prisma.user.create({ data: { tenantId, name, role, email: `${name.split(" ")[0].toLowerCase()}@marigold.test`, password, lastSeenAt: ago(int(1, 900)), ...extra } });
  const owner = await person("Maya Dutta", "owner", { pinHash }), manager = await person("Rahul Sinha", "manager", { pinHash }), cashier = await person("Pooja Das", "cashier"), second = await person("Imran Ali", "cashier", { staffStatus: "on_leave" });
  await prisma.staffBranch.createMany({ data: [[manager, lake], [manager, park], [cashier, lake], [second, park]].map(([u, b]) => ({ userId: u.id, branchId: b.id })) });

  const items = [];
  let sort = 0;
  for (const [label, dishes] of Object.entries(MENU)) {
    const cat = await prisma.category.create({ data: { id: `${SLUG}-c${sort}`, tenantId, key: label.toLowerCase().replace(/\W+/g, "-"), label, sort: sort++ } });
    for (const [name, price, img, desc, kcal, signature] of dishes) items.push(await prisma.item.create({ data: { id: `${SLUG}-i${items.length}`, tenantId, categoryId: cat.id, name, price, pricePaise: price * 100, img: photo(img), desc, kcal, caffeine: label === "Coffee" ? 130 : label === "Tea" ? 45 : 0, signature: !!signature, prepMins: int(4, 8), sort: items.length, type: label === "Food" ? "food" : "drink" } }));
  }
  const shape = ["round", "square", "long", "sofa"];
  const tables = [];
  for (let i = 0; i < 12; i++) tables.push(await prisma.table.create({ data: { tenantId, branchId: lake.id, label: `T${i + 1}`, seats: [2, 2, 4, 4, 6][i % 5], zone: i < 4 ? "Window side" : i < 8 ? "Main room" : "Terrace", shape: shape[i % 4], sort: i, qrCode: randomBytes(9).toString("base64url") } }));
  for (let i = 0; i < 6; i++) await prisma.table.create({ data: { tenantId, branchId: park.id, label: `P${i + 1}`, seats: 4, zone: "Main room", sort: i, qrCode: randomBytes(9).toString("base64url") } });

  const guests = [];
  for (const [i, name] of GUESTS.entries()) guests.push(await prisma.user.create({ data: { tenantId, name, role: "customer", email: `guest${i}@marigold.test`, password, phone: `+9190000${String(10000 + i)}`, phoneVerified: true, points: int(2, 60) * 10, createdAt: dayStart(int(1, 55)) } }));

  // Forty-five days of sales: busy mornings and evenings, busier at the weekend, slowly growing.
  const orders = [], lines = [], points = [];
  const HOURS = [8, 9, 9, 9, 10, 10, 11, 12, 13, 13, 14, 16, 17, 17, 18, 18, 18, 19, 19, 20, 21];
  const numbers = { [lake.id]: 0, [park.id]: 0 };
  const bill = (at, at_, more = {}) => {
    const id = `${SLUG}-o${orders.length}`, n = ++numbers[at_.id], chosen = new Map();
    for (let k = int(1, 3); k > 0; k--) chosen.set(pick(items), int(1, 2));
    let subtotal = 0;
    for (const [item, qty] of chosen) { subtotal += item.price * qty; lines.push({ id: `${id}-${item.id}`, orderId: id, itemId: item.id, name: item.name, size: "", unit: item.price, unitPaise: item.price * 100, qty, prepSecondsSnapshot: item.prepMins * 60 }); }
    const tax = Math.round(subtotal * 0.05), total = subtotal + tax, guest = rnd() < 0.72 ? pick(guests) : null, pos = rnd() < 0.4, method = pick(["upi", "upi", "upi", "card", "cash"]), table = !pos && at_ === lake ? pick(tables) : null;
    const done = new Date(at.getTime() + int(6, 14) * 60_000);
    const order = {
      id, tenantId, branchId: at_.id, userId: (guest || cashier).id, staffId: pos ? cashier.id : null, source: pos ? "pos" : "online", subtotal, tax, reward: 0, total,
      subtotalPaise: subtotal * 100, taxPaise: tax * 100, rewardPaise: 0, discountPaise: 0, loyaltyDiscountPaise: 0, totalPaise: total * 100, cgst: Math.floor(tax / 2), sgst: tax - Math.floor(tax / 2), cgstPaise: tax * 50, sgstPaise: tax * 50,
      orderNo: `${at_.code}-${String(n).padStart(4, "0")}`, invoiceNo: `INV-${at_.code}-${String(n).padStart(5, "0")}`, payment: method, paymentMethod: method, paymentStatus: "paid", paidAt: at, createdAt: at,
      fulfilment: table ? "dinein" : "pickup", tableId: table?.id || null, tableLabel: table?.label || null, status: "completed", preparingAt: new Date(at.getTime() + 60_000), readyAt: done, completedAt: done, promisedAt: new Date(at.getTime() + 13 * 60_000), promiseKept: true, pointsEarned: guest ? Math.floor(subtotal / 10) : 0, ...more,
    };
    if (order.pointsEarned) points.push({ tenantId, userId: order.userId, orderId: id, delta: order.pointsEarned, reason: pos ? "sale" : "order", createdAt: at });
    orders.push(order);
    return order;
  };
  for (let back = 44; back >= 0; back--) {
    const start = dayStart(back), weekend = [0, 6].includes(new Date(start.getTime() + IST).getUTCDay());
    for (const [where, base] of [[lake, 30], [park, 17]]) for (let i = 0; i < Math.round((base + (44 - back) * 0.45) * (weekend ? 1.45 : 1) * (0.85 + rnd() * 0.3)); i++) {
      const at = new Date(start.getTime() + (pick(HOURS) * 60 + int(0, 59)) * 60_000);
      if (at < ago(20)) bill(at, where, rnd() < 0.012 ? { status: "cancelled", cancelledAt: at, completedAt: null, readyAt: null, cancelReason: "Guest changed their mind" } : {});
    }
  }
  // And what is happening right now.
  const open = { completedAt: null, readyAt: null, promiseKept: null };
  for (const [minutes, status, more] of [[2, "placed"], [4, "placed"], [5, "placed"], [7, "preparing"], [9, "preparing"], [11, "preparing"], [13, "ready", { readyAt: ago(2) }], [15, "ready", { readyAt: ago(1) }]]) bill(ago(minutes), lake, { ...open, preparingAt: status === "placed" ? null : ago(minutes - 2), promisedAt: ahead(13 - minutes), status, ...more });
  for (const minutes of [1, 3]) bill(ago(minutes), lake, { ...open, status: "placed", preparingAt: null, payment: "counter", paymentMethod: null, paymentStatus: "pending", paidAt: null, invoiceNo: null, staffId: null, source: "online", pointsEarned: 0 });
  await prisma.order.createMany({ data: orders });
  await prisma.orderItem.createMany({ data: lines });
  await prisma.pointsEntry.createMany({ data: points });
  for (const b of [lake, park]) await prisma.branch.update({ where: { id: b.id }, data: { orderSeq: numbers[b.id], invoiceSeq: numbers[b.id] } });

  await prisma.tillShift.create({ data: { tenantId, branchId: lake.id, openedAt: ago(Math.min(300, (now - dayStart(0)) / 60_000)), openedById: cashier.id, openedByName: cashier.name, openingFloat: 2000, openingFloatPaise: 200000 } });
  const recent = orders.filter((o) => o.status === "completed" && o.userId !== cashier.id).slice(-60);
  for (const [i, [rating, comment]] of SAID.entries()) { const o = recent[i * 9]; await prisma.feedback.create({ data: { tenantId, branchId: o.branchId, orderId: o.id, userId: o.userId, name: guests.find((g) => g.id === o.userId)?.name, rating, comment, createdAt: ago(60 * (i * 7 + 2)), ...(i === 2 ? { reply: "Thank you! We'll make sure it's hot next time.", repliedAt: ago(300), repliedBy: manager.name } : {}) } }); }
  await prisma.reward.createMany({ data: [{ tenantId, title: "Free Cappuccino", type: "freeItem", cost: 250, itemId: items[0].id, itemName: items[0].name }, { tenantId, title: "₹100 off your bill", type: "discount", cost: 400, amount: 100, amountPaise: 10000 }] });
  await prisma.discount.createMany({ data: [{ tenantId, code: "MONSOON10", percent: 10 }, { tenantId, code: "FIRSTCUP", percent: 15 }] });
  await prisma.banner.createMany({ data: [{ tenantId, title: "Cold brew season", subtitle: "Steeped for eighteen hours", imageUrl: photo("1461023058943-07fcbe16d735"), sort: 0 }, { tenantId, title: "Breakfast till noon", subtitle: "Croissant and coffee", imageUrl: photo("1555507036-ab1f4038808a"), sort: 1 }] });
  await prisma.socialPost.createMany({ data: guests.slice(0, 3).map((g, i) => ({ tenantId, userId: g.id, url: "https://www.instagram.com/p/example", note: ["My Sunday spot", "That foam!", "Work from here days"][i], createdAt: ago(60 * (i + 1)) })) });
  await prisma.campaign.create({ data: { tenantId, name: "Cold brew is back", segment: "all", template: "Hi {name}, cold brew is back at Marigold. Your first one this week earns double points.", status: "sent", audience: 16, sentCount: 16, createdAt: dayStart(3) } });
  const ticket = await prisma.ticket.create({ data: { tenantId, subject: "Second printer for the kitchen", priority: "medium", openedBy: owner.name, dueAt: ahead(600), createdAt: ago(200) } });
  await prisma.ticketMessage.create({ data: { ticketId: ticket.id, author: owner.name, authorId: owner.id, side: "cafe", body: "We'd like the hot kitchen to have its own printer. Can we set up two?", createdAt: ago(200) } });
  if (!(await prisma.lead.count())) await prisma.lead.createMany({ data: [["The Corner Cup", "Aditi Ghosh", "Kolkata", "enquiry"], ["Brew Theory", "Sameer Jain", "Pune", "demo"], ["Filter House", "Lakshmi R", "Chennai", "qualified"]].map(([shop, name, city, stage], i) => ({ cafe: shop, name, city, stage, email: `lead${i}@example.test`, phone: `+9180000${10000 + i}`, nextStep: "Call back", remindAt: ahead(60 * 24 * i) })) });
  return { guests: guests.length, orders: orders.length };
}

try {
  await remove();
  if (process.argv.includes("--remove")) console.log("Marigold Café is gone.");
  else { const made = await build(); console.log(`Marigold Café is ready: ${made.orders} orders, ${made.guests} guests. Sign in as maya@marigold.test (owner) or pooja@marigold.test (till).`); }
} catch (e) { console.error(e.message.slice(-900)); process.exitCode = 1; } finally { await prisma.$disconnect(); }
