import { readdirSync } from "node:fs";
import { join } from "node:path";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

// The migrations this version of the app came with, or null when the folder isn't on the server.
const shipped = () => {
  try { return readdirSync(join(process.cwd(), "prisma", "migrations"), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name); }
  catch { return null; }
};

async function ready() {
  if (!process.env.DATABASE_URL || !process.env.NEXTAUTH_SECRET) return false;
  const rows = await prisma.$queryRaw`select "migration_name" as "name", "finished_at" is not null as "done" from "_prisma_migrations" where "rolled_back_at" is null`;
  const done = new Set(rows.filter((r) => r.done).map((r) => r.name)), needed = shipped();
  return needed ? needed.every((name) => done.has(name)) : rows.length > 0 && rows.every((r) => r.done);
}

// 200 once the database answers and is up to date, 503 before. Anybody may ask, so what is
// wrong only goes to our own log.
export async function GET() {
  const ok = await ready().catch((e) => { console.error("[ready]", e.message); return false; });
  return NextResponse.json({ status: ok ? "ready" : "unavailable" }, { status: ok ? 200 : 503, headers: { "cache-control": "no-store" } });
}
