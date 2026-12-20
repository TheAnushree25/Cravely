import { PrismaClient } from "@prisma/client";

export default async function setup() {
  const db = new URL(process.env.TEST_DATABASE_URL);
  const slug = process.env.DEFAULT_TENANT_SLUG;
  if (!["127.0.0.1","localhost"].includes(db.hostname) || db.pathname !== "/atlas_test" || !/^qrtest[a-z0-9-]+$/.test(slug)) {
    throw new Error("Use a disposable local atlas_test deployment and qrtest slug.");
  }
  const prisma = new PrismaClient({ datasourceUrl: db.href });
  try {
    await prisma.tenant.upsert({ where: { slug }, update: {}, create: { name: "Maple Coffee", slug } });
  } finally { await prisma.$disconnect(); }
}
