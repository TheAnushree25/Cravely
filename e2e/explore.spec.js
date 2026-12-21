import { test, expect } from "@playwright/test";

// Local prisma/seed.js fixtures only. Supply a test password, never live account details.
test.beforeEach(async ({ baseURL }) => {
  test.skip(!process.env.EXPLORE_TEST_PASSWORD || !["127.0.0.1", "localhost"].includes(new URL(baseURL).hostname), "Local seeded preview only");
});

async function fits(page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
}

async function capture(page, name) {
  await fits(page);
  await page.screenshot({ path: test.info().outputPath(name + ".png"), animations: "disabled" });
}

async function login(page, email) {
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(process.env.EXPLORE_TEST_PASSWORD);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}

test("the café front door still opens the original guest menu", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("searchbox", { name: "Search the menu" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Add / }).first()).toBeVisible();
  await capture(page, "guest");
});

for (const [name, email, area] of [
  ["owner", "demo@shoku.app", "admin"],
  ["second", "owner@bluetokai.app", "admin"],
  ["platform", "super@shoku.app", "super"],
]) {
  test(name + " console navigation", async ({ page }) => {
    test.setTimeout(160000);
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    page.on("response", r => { if (r.status() >= 400 && new URL(r.url()).pathname.startsWith("/api/")) errors.push(r.status() + " " + new URL(r.url()).pathname); });
    await page.goto("/" + area + "/login");
    if (name === "second") {
      await page.getByRole("link", { name: /Blue Tokai/ }).click();
      await expect(page.locator('[aria-current="page"]')).toContainText("Blue Tokai");
    }
    await capture(page, name + "-login");
    await login(page, email);
    const nav = page.getByRole("navigation", { name: "Console" });
    await expect(nav).toBeVisible({ timeout: 12000 });
    await expect(page.locator("main h1").first()).toBeVisible();
    await expect(page.locator(".metric-cover")).toBeVisible({ timeout: 10000 });
    await capture(page, name);
    if (name === "second") {
      const me = await (await page.request.get("/api/admin/me")).json();
      expect(me.cafe.slug).toBe("bluetokai");
      const tables = await (await page.request.get("/api/tables?branchId=" + me.branches[0].id)).json();
      expect(tables.length).toBeGreaterThan(0);
      const scan = new URL(tables[0].url);
      expect(scan.pathname).toMatch(/^\/c\/bluetokai\/t\//);
      const phone = await page.context().browser().newPage();
      await phone.goto(scan.href);
      await expect(phone.getByRole("heading", { name: "Table " + tables[0].label })).toBeVisible();
      await phone.close();
      await page.goto("/c/cbtl/menu");
      expect((await page.request.get("/api/admin/me")).status()).toBe(403);
      return;
    }
    if (name === "owner") {
      await page.getByRole("navigation", { name: "Quick actions" }).getByRole("link", { name: "Tables & QR" }).click();
      await page.getByRole("button", { name: /^T1 / }).click();
      const panel = page.getByRole("dialog");
      const download = page.waitForEvent("download");
      await panel.getByRole("link", { name: "Download" }).click();
      expect((await download).suggestedFilename()).toContain(".svg");
      const guestTab = page.waitForEvent("popup");
      await panel.getByRole("link", { name: "Open as a guest" }).click();
      const guest = await guestTab;
      await expect(guest.getByRole("heading", { name: "Table T1" })).toBeVisible();
      await guest.close();
      await panel.getByRole("button", { name: "Close", exact: true }).click();
      await page.getByRole("button", { name: "Add tables", exact: true }).click();
      await panel.getByText("Just one", { exact: true }).click();
      await expect(panel.getByLabel("Name", { exact: true })).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(panel).toHaveCount(0);
    }
    const destinations = await nav.locator("a").evaluateAll(links => links.map(a => a.getAttribute("href")));
    expect(destinations.length).toBeGreaterThan(5);
    for (const href of destinations.filter(url => url.startsWith("/" + area + "/"))) {
      await test.step(href, async () => {
        await nav.locator('a[href="' + href + '"]').click();
        await expect(page).toHaveURL(new RegExp(href + "(?:[?]|$)"));
        await expect(page.locator("main h1").first()).toBeVisible();
        await page.waitForLoadState("networkidle", { timeout: 3000 }).catch(() => {});
        await fits(page);
        if (href === "/super/cafes") {
          await page.getByRole("button", { name: /More filters/ }).click();
          await page.getByRole("button", { name: "Done" }).click();
          await page.getByRole("link", { name: "Set up a café" }).click();
          await expect(page).toHaveURL(/cafes\/new/);
        }
      });
    }
    for (const href of destinations.filter(url => !url.startsWith("/" + area))) {
      const documentPage = await page.context().newPage();
      const response = await documentPage.goto(href);
      expect(response.ok(), href).toBe(true);
      await documentPage.close();
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole("button", { name: "Open menu" }).click();
    await page.getByRole("navigation", { name: "Console" }).locator('a[aria-current="page"]').click();
    await expect(page.getByRole("button", { name: "Open menu" })).toBeVisible();
    await page.getByRole("button", { name: "Open menu" }).click();
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(new RegExp("/" + area + "/login"));
    expect(errors).toEqual([]);
  });
}
