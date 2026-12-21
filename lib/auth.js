import { cookies, headers } from "next/headers";
import CredentialsProvider from "next-auth/providers/credentials";
import GoogleProvider from "next-auth/providers/google";
import { prisma } from "./db";
import { clientIp, sharedLimit } from "./rateLimit";
import { verifyOtp } from "./otp";
import { googleGuest } from "@/modules/access/google";
import { cafeSlugFromHost, parseHost, safeReturnUrl } from "@/modules/access/hosts";
import { DEMO_COOKIE, selectedSlug } from "@/modules/access/demo";
import { audienceForRole } from "@/modules/access/sessions";
import { isStaffRole } from "@/modules/access/rules";
import { secretMatches } from "@/modules/access/secrets";
import { applySession, applyToken } from "@/modules/access/sessions";

export const googleEnabled = () => !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);

// Opt-in: when COOKIE_DOMAIN is set (e.g. ".shoku.maplestudios.co.in"), the sign-in cookies
// are shared by all café addresses. Google needs that: it always returns to the main
// address, where the cookies set at the café's own address have to be readable too.
// When unset (a PC, or a single address), NextAuth's own settings are used.
const COOKIE_DOMAIN = process.env.COOKIE_DOMAIN || "";
const shared = { sameSite: "lax", path: "/", secure: true, domain: COOKIE_DOMAIN };
const sharedCookies = {
  sessionToken: { name: "__Secure-next-auth.session-token", options: { ...shared, httpOnly: true } },
  callbackUrl: { name: "__Secure-next-auth.callback-url", options: shared },
  csrfToken: { name: "__Secure-next-auth.csrf-token", options: { ...shared, httpOnly: true } },
  state: { name: "__Secure-next-auth.state", options: { ...shared, httpOnly: true, maxAge: 900 } },
  pkceCodeVerifier: { name: "__Secure-next-auth.pkce.code_verifier", options: { ...shared, httpOnly: true, maxAge: 900 } },
  nonce: { name: "__Secure-next-auth.nonce", options: { ...shared, httpOnly: true } },
};

const hostOf = (req) => req?.headers?.host || (typeof req?.headers?.get === "function" ? req.headers.get("host") : "") || "";
const signedIn = (u) => ({ id: u.id, name: u.name, email: u.email, role: u.role, tenantId: u.tenantId, sessionEpoch: u.sessionEpoch });

// Reasons that may be told to the person at the sign-in page. Any other failure is logged
// and shown as "try again", so nothing from the inside ends up in a web address.
class Told extends Error {}

async function guarded(work) {
  try {
    return await work();
  } catch (e) {
    if (e instanceof Told) throw e;
    console.error("[sign-in]", e);
    throw new Error("TRY_AGAIN");
  }
}

const servingCafe = (slug) => (slug ? prisma.tenant.findUnique({ where: { slug }, select: { id: true, slug: true, status: true } }) : null);

// Which account an email address means depends on where it is typed. A café's address only
// knows that café's people. The platform console only knows the platform team. On a
// developer's PC both live at the same address.
// The NextAuth credentials callback passes headers and body but no cookie map.
async function demoChoice(host) {
  return parseHost(host).kind === "demo" ? (await cookies()).get(DEMO_COOKIE)?.value : undefined;
}

async function passwordAccount(host, email, choice) {
  const here = parseHost(host);
  if (["platform", "apex", "demo"].includes(here.kind)) {
    const team = await prisma.user.findFirst({ where: { email, role: "superadmin", tenantId: null } });
    if (team || here.kind !== "demo") return team;
  }
  const cafe = await servingCafe(selectedSlug(host, choice));
  if (!cafe) return null;
  const user = await prisma.user.findFirst({ where: { email, tenantId: cafe.id, role: { not: "superadmin" } } });
  // A suspended café's team can still get in to see why, and to pay or write to support.
  return cafe.status === "suspended" && !isStaffRole(user?.role) ? null : user;
}

const LOCK_AFTER = 8;
const LOCK_MS = 15 * 60_000;

async function passwordSignIn(creds, req) {
  const email = String(creds?.email || "").trim().toLowerCase();
  const password = typeof creds?.password === "string" ? creds.password : "";
  if (!email || !password || email.length > 190 || password.length > 200) return null;

  const ip = clientIp(req);
  const [perPerson, perPlace] = await Promise.all([
    sharedLimit(`login:${ip}:${email}`, { limit: 8, windowMs: 60_000 }),
    sharedLimit(`login:${ip}`, { limit: 60, windowMs: 600_000 }),
  ]);
  if (!perPerson.ok || !perPlace.ok) throw new Told("TOO_MANY_TRIES");

  // An unknown address, a locked account and a wrong password take equally long and get
  // the same answer, so the form can't be used to find out who has an account.
  const user = await passwordAccount(hostOf(req), email, await demoChoice(hostOf(req)));
  const locked = !!user?.lockedUntil && user.lockedUntil > new Date();
  const right = await secretMatches(password, user?.password);
  if (!user || locked) return null;
  if (!right) {
    const { failedLogins } = await prisma.user.update({ where: { id: user.id }, data: { failedLogins: { increment: 1 } }, select: { failedLogins: true } });
    if (failedLogins >= LOCK_AFTER) await prisma.user.update({ where: { id: user.id }, data: { failedLogins: 0, lockedUntil: new Date(Date.now() + LOCK_MS) } });
    return null;
  }
  if (creds.audience && audienceForRole(user.role) !== creds.audience) return null;
  if (user.role !== "customer" && user.staffStatus !== "active") throw new Told("ACCOUNT_OFF");
  if (user.failedLogins || user.lockedUntil) await prisma.user.update({ where: { id: user.id }, data: { failedLogins: 0, lockedUntil: null } });
  return signedIn(user);
}

async function codeSignIn(creds, req) {
  const cafe = await servingCafe(selectedSlug(hostOf(req), await demoChoice(hostOf(req))));
  if (!cafe || cafe.status === "suspended") return null;
  const { ok } = await sharedLimit(`otpv:${clientIp(req)}`, { limit: 60, windowMs: 600_000 });
  if (!ok) throw new Told("TOO_MANY_TRIES");
  const user = await verifyOtp(cafe.id, creds?.phone, creds?.code);
  return user && signedIn(user);
}

// Google always comes back to the main address. The café the person started from is in the
// page they are to return to, which NextAuth keeps in a cookie.
async function googleSignIn({ user, profile }) {
  const [h, jar] = await Promise.all([headers(), cookies()]);
  let host = h.get("host");
  let origin = "";
  if (!cafeSlugFromHost(host)) {
    const kept = jar.get("__Secure-next-auth.callback-url")?.value || jar.get("next-auth.callback-url")?.value;
    try { const back = new URL(kept); host = back.host; if (cafeSlugFromHost(host)) origin = back.origin; } catch { host = ""; }
  }
  const { user: guest, refused } = await googleGuest({
    db: prisma, cafe: await servingCafe(selectedSlug(host, jar.get(DEMO_COOKIE)?.value)), email: user?.email, name: user?.name, verified: profile?.email_verified,
  });
  if (refused) return `${origin}/login?error=google-${refused}`;
  Object.assign(user, signedIn(guest));
  return true;
}

export const authOptions = {
  session: { strategy: "jwt" },
  ...(COOKIE_DOMAIN ? { useSecureCookies: true, cookies: sharedCookies } : {}),
  providers: [
    CredentialsProvider({
      name: "Credentials",
      credentials: { email: { label: "Email", type: "email" }, password: { label: "Password", type: "password" } },
      authorize: (creds, req) => guarded(() => passwordSignIn(creds, req)),
    }),
    CredentialsProvider({
      id: "otp",
      name: "Phone code",
      credentials: { phone: { label: "Phone", type: "tel" }, code: { label: "Code", type: "text" } },
      authorize: (creds, req) => guarded(() => codeSignIn(creds, req)),
    }),
    ...(googleEnabled() ? [GoogleProvider({ clientId: process.env.GOOGLE_CLIENT_ID, clientSecret: process.env.GOOGLE_CLIENT_SECRET })] : []),
  ],
  pages: { signIn: "/login", error: "/login" },
  callbacks: {
    async signIn({ user, account, profile }) {
      if (account?.provider !== "google") return true;
      try {
        return await googleSignIn({ user, profile });
      } catch (e) {
        console.error("[sign-in] google", e);
        return "/login?error=TRY_AGAIN";
      }
    },
    redirect: ({ url, baseUrl }) => safeReturnUrl(url, baseUrl),
    async jwt({ token, user }) {
      return user ? applyToken(token, user) : token;
    },
    async session({ session, token }) {
      return applySession(session, token);
    },
  },
  secret: process.env.NEXTAUTH_SECRET,
};
