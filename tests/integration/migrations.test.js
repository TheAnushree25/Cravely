import { describe, expect, it } from "vitest";
import fs from "node:fs";

describe("migrations", () => {
  it("keeps reviewed SQL for baseline, staged models and parity contracts", () => {
    expect(fs.existsSync("prisma/migrations/0000_baseline/migration.sql")).toBe(true);
    expect(fs.existsSync("prisma/migrations/0001_staged_models/migration.sql")).toBe(true);
    expect(fs.existsSync("prisma/migrations/0002_parity_contracts/migration.sql")).toBe(true);
    const baseline = fs.readFileSync("prisma/migrations/0000_baseline/migration.sql", "utf8");
    expect(baseline).toContain('CREATE TABLE "Tenant"');
    expect(baseline).not.toContain('CREATE TABLE "Branch"');
  });
});
