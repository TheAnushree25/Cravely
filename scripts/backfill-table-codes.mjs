import { PrismaClient } from "@prisma/client";
import crypto from "node:crypto";

const prisma = new PrismaClient();
const code = () => crypto.randomBytes(16).toString("base64url");

const tables = await prisma.table.findMany({ where: { OR: [{ qrCode: null }, { qrCode: "" }] } });
for (const table of tables) {
  await prisma.table.update({ where: { id: table.id }, data: { qrCode: code(), legacyQrAllowed: true } });
}
console.log(`backfilled ${tables.length} table codes`);
await prisma.$disconnect();
