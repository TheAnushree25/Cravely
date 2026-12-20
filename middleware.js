import { NextResponse } from "next/server";
import { assertSameOrigin } from "@/modules/access/origin";
import { parseHost } from "@/modules/access/hosts";
import { placeFor } from "@/modules/access/routes";

export function middleware(req) {
  const { kind } = parseHost(req.headers.get("host"));
  const path = req.nextUrl.pathname;

  // Every change made from a browser has to come from this very site. NextAuth and the
  // payment gateway's signed calls bring their own proof.
  if (path.startsWith("/api/") && !path.startsWith("/api/auth/") &&
      path !== "/api/payments/razorpay/webhook" && !["GET", "HEAD", "OPTIONS"].includes(req.method)) {
    try { assertSameOrigin(req); }
    catch { return NextResponse.json({ error: "Request origin did not match." }, { status: 403 }); }
  }

  const { go, to } = placeFor(kind, path);
  if (go === "refuse") return NextResponse.json({ error: "Not found." }, { status: 404 });
  if (go === "next") return NextResponse.next();
  const url = req.nextUrl.clone();
  url.pathname = to;
  return go === "redirect" ? NextResponse.redirect(url) : NextResponse.rewrite(url);
}

export const config = {
  matcher: ["/api/:path*", "/((?!_next/static|_next/image|favicon.ico|docs|.*\\.).*)"],
};
