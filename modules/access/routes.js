// Which pages belong to which address. Three kinds of address reach the same app:
//   cafe / demo   one café: its storefront and its team's console
//   platform      the platform team's console
//   apex          the public website
// Everything else is sent where it belongs, so a page never opens without its café.

const under = (path, base) => path === base || path.startsWith(`${base}/`);
const any = (path, bases) => bases.some((b) => under(path, b));

const CAFE_ONLY = [
  "/admin", "/account", "/ai", "/cart", "/checkout", "/feedback", "/item", "/menu", "/order", "/print", "/register",
  "/rewards", "/set-password", "/shop", "/success", "/t", "/table", "/track",
];
const PLATFORM_PAGES = ["/super", "/pitch", "/research", "/guide", "/unknown-host"];
const ALWAYS = ["/api/auth", "/api/cron", "/api/health", "/api/ready"]; // sign-in, and what the server asks itself

// → { go: "next" } | { go: "rewrite" | "redirect", to } | { go: "refuse" } (an API call that isn't there)
export function placeFor(kind, path) {
  const call = under(path, "/api");
  if (any(path, ALWAYS)) return { go: "next" };
  if (kind === "unknown") return call ? { go: "refuse" } : { go: "rewrite", to: "/unknown-host" };

  if (kind === "platform") {
    if (any(path, ["/api/super", "/api/pitch"])) return { go: "next" };
    if (call) return { go: "refuse" };
    if (under(path, "/console")) return { go: "redirect", to: path.replace(/^\/console/, "/super") };
    if (under(path, "/login")) return { go: "redirect", to: "/super/login" };
    return any(path, PLATFORM_PAGES) ? { go: "next" } : { go: "redirect", to: "/super" };
  }

  const platformPath = any(path, ["/super", "/api/super"]);
  if (kind === "apex") {
    if (under(path, "/login") || any(path, CAFE_ONLY)) return { go: "rewrite", to: "/find-cafe" };
    return { go: "next" };
  }
  if (kind === "cafe" && platformPath) return call ? { go: "refuse" } : { go: "rewrite", to: "/unknown-host" };
  // A first Vercel deploy has no public website address yet, so the front page for café
  // owners opens at /for-cafes there. Its front door stays the café's menu.
  if (kind === "demo" && path === "/for-cafes") return { go: "rewrite", to: "/" };
  if (path === "/") return { go: "rewrite", to: "/menu" };
  return { go: "next" };
}
