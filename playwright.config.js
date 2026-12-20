import { defineConfig } from "@playwright/test";

export default defineConfig({
  globalSetup: process.env.QR_E2E === "1" ? "./e2e/qr-setup.js" : undefined,
  testDir: "e2e",
  timeout: 30_000,
  use: { channel: process.env.PLAYWRIGHT_CHANNEL || undefined, baseURL: process.env.PLAYWRIGHT_BASE_URL || "http://localhost:3000" },
});
