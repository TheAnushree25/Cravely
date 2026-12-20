import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const dry = process.argv.includes("--dry-run");

function parseLocations(raw) {
  try {
    const rows = JSON.parse(raw || "[]");
    return Array.isArray(rows) ? rows : [];
  } catch {
    return [];
  }
}

async function main() {
  const tenants = await prisma.tenant.findMany();
  const exceptions = [];
  for (const tenant of tenants) {
    const existing = await prisma.branch.findMany({ where: { tenantId: tenant.id } });
    const locations = parseLocations(tenant.locations);
    if (existing.length === 0) {
      const planned = locations.length
        ? locations.map((loc, i) => ({ name: loc.label || loc.name || `Outlet ${i + 1}`, code: i === 0 ? "MAIN" : `B${i + 1}`, address: loc.address || "" }))
        : [{ name: tenant.storeName || tenant.name, code: "MAIN", address: tenant.address || "" }];
      console.log(`${tenant.slug}: create ${planned.map((p) => p.code).join(", ")}`);
      if (!dry) {
        for (const row of planned) {
          await prisma.branch.create({ data: { tenantId: tenant.id, ...row } });
        }
      }
    }
    const branches = dry ? existing : await prisma.branch.findMany({ where: { tenantId: tenant.id } });
    const main = branches.find((b) => b.code === "MAIN") || branches[0];
    if (!main) continue;
    const tables = await prisma.table.findMany({ where: { tenantId: tenant.id, branchId: null } });
    for (const table of tables) {
      if (branches.length === 1) {
        if (!dry) await prisma.table.update({ where: { id: table.id }, data: { branchId: main.id } });
      } else {
        exceptions.push({ tenant: tenant.slug, tableId: table.id, label: table.label, reason: "ambiguous branch" });
      }
    }
  }
  if (exceptions.length) {
    console.log("exceptions", JSON.stringify(exceptions, null, 2));
  }
}

main().finally(() => prisma.$disconnect());
