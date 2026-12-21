import { NextResponse } from "next/server";
import { parseHost } from "@/modules/access/hosts";
import { DEMO_COOKIE, demoSlugs } from "@/modules/access/demo";
import { getTenantBySlug } from "@/lib/tenant";

// A document navigation, never a prefetched Link. Only known entry points may follow
// the slug. Keep the invitation token out of both the cookie and the next page.
export async function GET(req, { params }) {
  const { slug, path = [] } = await params;
  const site = parseHost(req.headers.get("host"));
  const route = "/" + path.join("/");
  const invite = route === "/api/admin/invitation/open";
  if (!demoSlugs(site).includes(slug) ||
      !(["/", "/menu", "/admin/login", "/login"].includes(route) || invite || /^\/t\/[A-Za-z0-9_-]+$/.test(route)) ||
      !await getTenantBySlug(slug)) {
    return new NextResponse("Café not found", { status: 404 });
  }
  const target = route === "/" ? "/menu" : route;
  const query = invite ? "?token=" + encodeURIComponent(req.nextUrl.searchParams.get("token") || "") : "";
  const res = new NextResponse(null, { status: 303, headers: { Location: target + query, "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" } });
  res.cookies.set(DEMO_COOKIE, slug, { httpOnly: true, sameSite: "lax", secure: req.nextUrl.protocol === "https:", path: "/" });
  return res;
}
