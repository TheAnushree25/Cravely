import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { clientIp, sharedLimit } from "@/lib/rateLimit";
import { parseHost, singleHostDemo } from "@/modules/access/hosts";
import { cafeEntry, demoSlugs } from "@/modules/access/demo";

export const dynamic = "force-dynamic";

const PAGES = { guest: "/login", staff: "/admin/login" };

// From the public website to a café's own address, by its name or the first part of its
// web address. A plain form, answered with a redirect.
export async function GET(req) {
  const q = new URL(req.url).searchParams;
  const typed = String(q.get("cafe") || "").trim().toLowerCase().slice(0, 80);
  const page = PAGES[q.get("as")] || PAGES.guest;
  const go = (to) => new NextResponse(null, { status: 303, headers: { Location: to } });
  const back = (problem) => go(`/find-cafe?problem=${problem}&as=${q.get("as") === "staff" ? "staff" : "guest"}`);
  if (!typed) return back("none");
  if (!(await sharedLimit(`find:${clientIp(req)}`, { limit: 30, windowMs: 600_000 })).ok) return back("busy");

  const slug = typed.replace(/^https?:\/\//, "").split(/[./]/)[0].replace(/[^a-z0-9-]/g, "");
  const cafe = (slug && await prisma.tenant.findUnique({ where: { slug }, select: { slug: true } }))
    || await prisma.tenant.findFirst({ where: { name: { equals: typed, mode: "insensitive" } }, select: { slug: true } });
  const host = req.headers.get("host");
  if (!cafe || (singleHostDemo(host) && !demoSlugs(parseHost(host)).includes(cafe.slug))) return back("none");
  return go(cafeEntry(cafe.slug, host) + page);
}
