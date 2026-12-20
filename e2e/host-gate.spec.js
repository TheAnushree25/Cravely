import { test, expect } from "@playwright/test";

test("unknown host fails closed", async ({ request }) => {
  const res = await request.get("/api/menu", { headers: { host: "evil.example" } });
  expect(res.status()).toBe(404);
});

test("health stays liveness only", async ({ request }) => {
  const res = await request.get("/api/health");
  expect(res.ok()).toBeTruthy();
  expect(await res.json()).toEqual({ status: "ok" });
});
