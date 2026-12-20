import { test, expect } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";

// Run only against a local, disposable test deployment, never the demo café.
test("two phones, counter service, private tracking and table switch", async ({ browser, page, baseURL }, info) => {
  test.skip(process.env.QR_E2E !== "1", "Requires a separate local QR test instance");
  test.setTimeout(75000);
  page.setDefaultTimeout(9500);
  const slug = process.env.DEFAULT_TENANT_SLUG;
  const db = new URL(process.env.TEST_DATABASE_URL);
  expect(["localhost", "127.0.0.1"]).toContain(new URL(baseURL).hostname);
  expect(["localhost", "127.0.0.1"]).toContain(db.hostname);
  expect(db.pathname).toBe("/atlas_test");
  expect(slug).toMatch(/^qrtest[a-z0-9-]+$/);
  const prisma = new PrismaClient({ datasourceUrl: db.href });
  const staff = await browser.newContext({ baseURL });
  const other = await browser.newContext({ baseURL });
  const password = randomUUID();
  const email = randomUUID() + "@example.test";
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  const capture = async name => {
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: info.outputPath(name + ".png"), fullPage: true });
  };
  try {
    const tenant = await prisma.tenant.upsert({ where: { slug }, update: {}, create: { name: "Maple Coffee", slug } });
    const tenantId = tenant.id;
    await prisma.tenant.update({ where: { id: tenantId }, data: { posEnabled: true } });
    const branch = await prisma.branch.findFirst({ where: { tenantId } }) ||
      await prisma.branch.create({ data: { tenantId, name: "Indiranagar", code: "MAIN", hands: 1 } });
    const branchId = branch.id;
    await prisma.user.create({ data: { tenantId, name: "Test owner", email, password: await bcrypt.hash(password, 4), role: "owner" } });
    const categoryId = tenantId + "-coffee";
    await prisma.category.upsert({ where: { id: categoryId }, update: {}, create: { id: categoryId, tenantId, label: "Coffee" } });
    const itemId = categoryId + "-latte";
    await prisma.item.upsert({ where: { id: itemId }, update: {}, create: { id: itemId, tenantId, categoryId, name: "Matcha latte", desc: "Stone-ground matcha and steamed milk", img: "/img/shoku-flatlay.webp", price: 210, prepMins: 8 } });
    const tables = [];
    for (const label of ["T7", "T8"]) {
      tables.push(await prisma.table.findFirst({ where: { tenantId, branchId, label } }) ||
        await prisma.table.create({ data: { tenantId, branchId, label, qrCode: randomUUID() } }));
    }
    const csrf = await (await staff.request.get("/api/auth/csrf")).json();
    await staff.request.post("/api/auth/callback/credentials", { form: { csrfToken: csrf.csrfToken, email, password, json: "true" } });
    const sheet = await staff.request.get("/api/tables?branchId=" + branchId);
    expect(sheet.status()).toBe(200);
    const table = (await sheet.json()).find(t => t.id === tables[0].id);
    expect(table.url).toBe(baseURL + "/t/" + tables[0].qrCode);
    const qr = await staff.request.get("/api/tables/" + table.id + "/qr");
    expect(await qr.text()).toContain("<path");
    expect((await other.request.get("/api/admin/orders/board")).ok()).toBe(false);
    const print = await staff.newPage();
    await print.goto("/admin/tables/print?branchId=" + branchId + "&id=" + table.id);
    await expect(print.getByRole("button", { name: /Print or save PDF/i })).toBeEnabled({ timeout: 10000 });
    await expect(print.locator("article img")).toHaveCount(1);
    await print.emulateMedia({ media: "print" });
    await expect(print.locator("article img")).toBeVisible();
    await print.pdf({ path: info.outputPath("table-print.pdf"), format: "A4" });
    await print.close();
    for (const width of [320, 430, 768, 1440]) {
      await page.setViewportSize({ width, height: 740 });
      await page.goto(table.url);
      await expect(page.getByRole("heading", { name: "Table T7" })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(table.url);
    await expect(page.getByRole("heading", { name: "Table T7" })).toBeVisible();
    await capture("scan");
    await page.getByRole("button", { name: /show me the menu/i }).click();
    await expect(page.getByText("Matcha latte").first()).toBeVisible();
    await expect(page.getByText("Table T7").first()).toBeVisible();
    await capture("menu");
    await page.getByRole("button", { name: /add/i }).first().click();
    await page.getByRole("link", { name: /view bag/i }).click();
    await page.getByRole("button", { name: "Checkout" }).click();
    await page.getByLabel("Mobile number").fill("9876501234");
    await page.getByLabel("Kitchen note").fill("No added sugar");
    await expect(page.getByRole("button", { name: /Place order/ })).toBeEnabled();
    await capture("checkout");
    await page.getByRole("button", { name: /Place order/ }).click();
    await expect(page.getByRole("heading", { name: /Pay at the counter/ })).toBeVisible();
    await capture("pending");
    const id = new URL(page.url()).pathname.split("/").pop();
    const bind = await other.request.post("/api/table-session", { data: { code: tables[0].qrCode } });
    expect(bind.ok()).toBe(true);
    expect((await other.request.get("/api/orders/" + id + "/tracking")).status()).toBe(404);
    const board = await (await staff.request.get("/api/admin/orders/board")).json();
    expect(board.awaitingPayment.find(o => o.id === id).kitchenNote).toBe("No added sugar");
    const kitchen = await staff.newPage();
    await kitchen.goto("/admin/kot");
    const ref = board.awaitingPayment.find(o => o.id === id).orderNo;
    const ticket = kitchen.locator("li").filter({ hasText: ref });
    await expect(ticket.getByText("No added sugar", { exact: false }).first()).toBeVisible();
    await ticket.getByLabel("Payment received by").selectOption("upi");
    await ticket.getByRole("button", { name: /Confirm/ }).click();
    await expect(page.getByText("Estimated arrival")).toBeVisible({ timeout: 9000 });
    await page.setViewportSize({ width: 320, height: 680 });
    await capture("tracking");
    await ticket.getByText("Adjust estimate").click();
    await ticket.getByLabel("Minutes remaining").fill("16");
    await ticket.getByLabel("Reason").fill("Additional preparation");
    await ticket.getByRole("button", { name: "Update guest estimate" }).click();
    await expect(page.getByText(/14–16 min/)).toBeVisible({ timeout: 9000 });
    await kitchen.close();
    // Force stream failure and make sure the visible tracker follows polling.
    await page.route("**/api/orders/*/events", route => route.abort());
    await page.reload();
    await expect(page.getByText("Auto-updating")).toBeVisible({ timeout: 8000 });
    for (const [status, title] of [["preparing", "Preparing"], ["ready", "On its way"], ["completed", "Served"]]) {
      const change = await staff.request.patch("/api/orders/" + id, { data: { status } });
      expect(change.status()).toBe(200);
      await expect(page.getByRole("heading", { name: title })).toBeVisible({ timeout: 9000 });
    }
    await page.getByRole("link", { name: "How was your order?" }).click();
    await page.getByRole("button", { name: "5", exact: true }).click();
    await page.getByRole("button", { name: "Send feedback" }).click();
    await expect(page.getByRole("heading", { name: "Thanks for sharing!" })).toBeVisible();
    await page.goto("/table");
    await expect(page.locator('a[href="/order/' + id + '"]')).toBeVisible();
    await page.goto("/t/" + tables[1].qrCode);
    await page.getByRole("button", { name: /show me the menu/i }).click();
    await page.getByRole("button", { name: "Switch to T8" }).click();
    await page.waitForURL("**/menu");
    await expect(page.getByText("Table T8").first()).toBeVisible();
    await page.goto("/table");
    await expect(page.getByRole("heading", { name: "Table T8" })).toBeVisible();
    await page.getByRole("button", { name: "Leave table" }).click();
    await page.getByRole("button", { name: "Yes, leave table" }).click();
    await expect(page.getByRole("heading", { name: /No table on this phone/ })).toBeVisible();
    const expire = await prisma.tableBinding.updateMany({
      where: { tenantId, tableId: table.id, revokedAt: null }, data: { expiresAt: new Date(Date.now() - 1000) },
    });
    expect(expire.count).toBeGreaterThan(0);
    expect(await (await other.request.get("/api/table-session")).json()).toBeNull();
    const invalid = await other.request.post("/api/orders/quote", { data: { fulfilment: "dinein", tableId: table.id } });
    expect(invalid.status()).toBe(409);
    const rotate = await staff.request.post("/api/tables/" + table.id + "/rotate");
    expect(rotate.status()).toBe(200);
    expect((await other.request.post("/api/table-session", { data: { code: tables[0].qrCode } })).status()).toBe(404);
    const disable = await staff.request.patch("/api/tables/" + tables[1].id, { data: { active: false } });
    expect(disable.ok()).toBe(true);
    try {
      expect((await other.request.post("/api/table-session", { data: { code: tables[1].qrCode } })).status()).toBe(404);
    } finally {
      await staff.request.patch("/api/tables/" + tables[1].id, { data: { active: true } });
    }
    const opened = await staff.request.post("/api/pos/shift/open", { data: { branchId, openingFloat: 100 } });
    expect(opened.status()).toBe(200);
    const sale = await staff.request.post("/api/pos/orders", {
      data: { branchId, paymentMethod: "cash", lines: [{ id: itemId, qty: 1 }] },
    });
    expect(sale.status()).toBe(200);
    const bill = await sale.json();
    expect(bill.total).toBe(210 + bill.tax);
    const closed = await staff.request.post("/api/pos/shift/close", { data: { branchId, countedCash: 100 + bill.total } });
    expect(closed.status()).toBe(200);
    expect((await closed.json()).variance).toBe(0);
    expect(errors).toEqual([]);
  } finally {
    await Promise.all([staff.close(), other.close()]);
    await prisma.$disconnect();
  }
});
