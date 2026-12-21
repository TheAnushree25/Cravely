// Exact host parsing. Unknown, nested, reserved and suspended hosts fail closed.

export const RESERVED = new Set([
  "www", "console", "admin", "api", "app", "mail", "assets", "static", "super",
]);

export function envBaseDomain() {
  return (process.env.BASE_DOMAIN || "shoku.maplestudios.co.in").toLowerCase();
}

export function envPlatformHost() {
  return (process.env.PLATFORM_HOST || `super.${envBaseDomain()}`).toLowerCase();
}

export function hostnameOf(host) {
  const h = String(host || "").trim().toLowerCase();
  return h.startsWith("[") ? h.slice(0, h.indexOf("]") + 1) : h.split(":")[0];
}

// This computer, or another device on the same network (a phone scanning a table code
// while the app is being tried out).
const LOCAL = /^(localhost|\[::1\]|127\.0\.0\.1|10(\.\d{1,3}){3}|192\.168(\.\d{1,3}){2}|172\.(1[6-9]|2\d|3[01])(\.\d{1,3}){2})$/;

// A live site is always reached by its own name. Local addresses only count while the
// app's own address (NEXTAUTH_URL) is local too, so nobody can pick the demo café on a
// live server by sending a made-up Host header.
export function localHostsAllowed() {
  if (process.env.NODE_ENV !== "production") return true;
  try {
    return LOCAL.test(new URL(process.env.NEXTAUTH_URL || "").hostname);
  } catch {
    return false;
  }
}

function hostFromUrl(raw) {
  if (!raw) return "";
  try {
    const value = String(raw).includes("://") ? String(raw) : `https://${raw}`;
    return hostnameOf(new URL(value).host);
  } catch {
    return "";
  }
}

// A first Vercel deploy has one public hostname and no café subdomains yet.
// That address serves the default café. Configured café, apex and platform
// hosts keep their usual meaning.
export function singleHostDemo(hostname, { baseDomain = envBaseDomain(), platformHost = envPlatformHost() } = {}) {
  const h = hostnameOf(hostname);
  if (!h || LOCAL.test(h)) return false;
  if (h === baseDomain || h === `www.${baseDomain}` || h === platformHost) return false;
  if (h.endsWith(`.${baseDomain}`)) return false;
  const allowed = new Set([
    hostFromUrl(process.env.NEXTAUTH_URL),
    hostFromUrl(process.env.VERCEL_URL),
    hostFromUrl(process.env.VERCEL_BRANCH_URL),
    hostFromUrl(process.env.VERCEL_PROJECT_PRODUCTION_URL),
  ].filter(Boolean));
  return allowed.has(h);
}

export function parseHost(host, { baseDomain = envBaseDomain(), platformHost = envPlatformHost(), allowLocal = localHostsAllowed() } = {}) {
  const h = hostnameOf(host);
  if (!h) return { kind: "unknown", host: h };
  if (LOCAL.test(h)) {
    if (!allowLocal) return { kind: "unknown", host: h, reason: "local" };
    return { kind: "demo", host: h, slug: process.env.DEFAULT_TENANT_SLUG || "cbtl" };
  }
  if (singleHostDemo(h, { baseDomain, platformHost })) {
    return { kind: "demo", host: h, slug: process.env.DEFAULT_TENANT_SLUG || "cbtl" };
  }
  if (h === platformHost || (allowLocal && h === "super.localhost")) return { kind: "platform", host: h };
  // Any café on a developer's PC: bluetokai.localhost:3000
  if (allowLocal && /^[a-z0-9-]+\.localhost$/.test(h)) return { kind: "cafe", host: h, slug: h.slice(0, -10), local: true };
  if (h === baseDomain || h === `www.${baseDomain}`) return { kind: "apex", host: h };
  if (h.endsWith(`.${baseDomain}`)) {
    const rest = h.slice(0, -(baseDomain.length + 1));
    if (!rest || rest.includes(".")) return { kind: "unknown", host: h, reason: "nested" };
    if (RESERVED.has(rest)) return { kind: "unknown", host: h, reason: "reserved" };
    return { kind: "cafe", host: h, slug: rest };
  }
  return { kind: "unknown", host: h };
}

export function cafeSlugFromHost(host) {
  const parsed = parseHost(host);
  if (parsed.kind === "cafe") return parsed.slug;
  if (parsed.kind === "demo") return parsed.slug;
  return null;
}

export function isPlatformHost(host) {
  return ["platform", "demo", "apex"].includes(parseHost(host).kind);
}

// Where one café's own pages live, for links that are shown on the platform console.
export function cafeOrigin(slug, host) {
  const parsed = parseHost(host);
  const port = /:\d+$/.exec(String(host || ""))?.[0] || "";
  if (parsed.kind === "demo") {
    if (LOCAL.test(parsed.host)) return slug === parsed.slug ? `http://${String(host).toLowerCase()}` : `http://${slug}.localhost${port}`;
    return `https://${parsed.host}`;
  }
  if (/(^|\.)localhost$/.test(parsed.host)) return `http://${slug}.localhost${port}`;
  return `https://${slug}.${envBaseDomain()}`;
}

// Where a browser may be sent after signing in or out: a page on this site, or on one of
// our own café addresses. Anything else ends at this site's front page.
export function safeReturnUrl(url, baseUrl) {
  const path = safeLocalPath(url, "");
  if (path) return new URL(path, baseUrl).toString();
  try {
    const to = new URL(String(url));
    if (to.username || to.password) return baseUrl;
    if (to.origin === new URL(baseUrl).origin) return to.toString();
    const { kind, local } = parseHost(to.host);
    if ((kind === "demo" || local) && /^https?:$/.test(to.protocol)) return to.toString();
    if (to.protocol === "https:" && ["cafe", "apex", "platform"].includes(kind)) return to.toString();
  } catch { /* not an address */ }
  return baseUrl;
}

export function safeLocalPath(value, fallback = "/") {
  const s = String(value || "");
  // eslint-disable-next-line no-control-regex
  if (!s.startsWith("/") || s.startsWith("//") || s.includes("\\") || s.includes("://") || /[\u0000-\u001f]/.test(s)) return fallback;
  return s;
}
