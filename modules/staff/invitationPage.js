import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { clientIp, sharedLimit } from "@/lib/rateLimit";
import { AppError } from "@/modules/shared/errors";
import { acceptInvite, INVITE_COOKIE, inviteCookie, readInvite } from "./invitations";

// The steps behind an invitation link, the same for a café's team and the platform's.
// `page` is where the form is, `signIn` where its owner signs in afterwards.

const go = (to) => new NextResponse(null, { status: 303, headers: { Location: to, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });

// 1. The link carries the secret once. It moves into a cookie scripts can't read, and the
//    address bar and history keep a clean page. Opening the link uses nothing up, so a
//    preview made by a messaging app does no harm.
export function openInvitation(req, page) {
  const token = new URL(req.url).searchParams.get("token") || "";
  const res = go(page);
  res.cookies.set(INVITE_COOKIE, token.slice(0, 100), inviteCookie);
  return res;
}

// 2. Who the link is for, as the page shows it.
export async function invitedPerson(tenantId) {
  const invite = await readInvite((await cookies()).get(INVITE_COOKIE)?.value, tenantId);
  return invite && { name: invite.person.name, email: invite.person.email, joining: invite.person.staffStatus === "invited", place: invite.person.tenant?.name || "" };
}

// 3. The form was sent.
export async function finishInvitation(req, { page, signIn, tenantId }) {
  const form = await req.formData().catch(() => null);
  const back = (problem) => go(`${page}?problem=${problem}`);
  if (!(await sharedLimit(`invite:${clientIp(req)}`, { limit: 20, windowMs: 600_000 })).ok) return back("busy");
  const password = form?.get("password");
  if (typeof password !== "string" || password !== form.get("again")) return back("match");
  try {
    await acceptInvite({ token: (await cookies()).get(INVITE_COOKIE)?.value, password, tenantId });
  } catch (e) {
    if (e instanceof AppError) return back(e.extra?.reason || "gone");
    console.error("[invitation]", e);
    return back("failed");
  }
  const res = go(`${signIn}?joined=1`);
  res.cookies.set(INVITE_COOKIE, "", { ...inviteCookie, maxAge: 0 });
  return res;
}
