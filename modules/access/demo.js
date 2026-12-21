import { cafeOrigin, parseHost, singleHostDemo } from "./hosts";

// Only the shared demo URL can switch cafés. Never use this preference to grant access.
// Staff sessions still have to match the resolved café in requireStaff.
export const DEMO_COOKIE = "cravely-cafe";

export function demoSlugs(site) {
  if (site.kind !== "demo") return [];
  const additional = process.env.DEMO_CAFE_SLUGS ?? (site.slug === "cbtl" ? "bluetokai" : "");
  return [...new Set([site.slug, ...additional.split(",").map(s => s.trim()).filter(s => /^[a-z0-9-]{1,63}$/.test(s))])];
}

export function selectedSlug(host, preference) {
  const site = parseHost(host);
  return demoSlugs(site).includes(preference) ? preference : site.slug || null;
}

// Always enter the requested café, even after a guest visited another one.
export function cafeEntry(slug, host) {
  const site = parseHost(host);
  if (site.kind === "demo" && (demoSlugs(site).includes(slug) || singleHostDemo(site.host))) {
    return cafeOrigin(site.slug, host) + "/c/" + slug;
  }
  return cafeOrigin(slug, host);
}
