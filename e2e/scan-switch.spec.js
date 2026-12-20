import { test, expect } from "@playwright/test";

test("unknown scan stays recoverable", async ({ page }) => {
  await page.goto("/t/not-a-real-code");
  await expect(page.getByRole("heading", { name: /counter/i })).toBeVisible();
});

test("table page has an empty state", async ({ page }) => {
  await page.goto("/table");
  await expect(page.getByRole("heading", { name: /No table on this phone/i })).toBeVisible();
});
