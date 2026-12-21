import { newToken } from "@/modules/shared/ids";
import { cafeEntry, demoSlugs } from "@/modules/access/demo";
import { envBaseDomain, parseHost, singleHostDemo } from "@/modules/access/hosts";

export function newQrCode() {
  return newToken(16);
}

export function tableUrl({ host, slug, code }) {
  const parsed = parseHost(host);
  const base = envBaseDomain();
  if (parsed.kind === "demo") {
    if (slug && demoSlugs(parsed).length > 1) return `${cafeEntry(slug, host)}/t/${code}`;
    if (singleHostDemo(parsed.host)) return `https://${parsed.host}/t/${code}`;
    const port = String(host).match(/:(\d{1,5})$/)?.[1];
    return `http://${parsed.host}${port && Number(port) <= 65535 ? ":" + port : ""}/t/${code}`;
  }
  const cafe = slug || parsed.slug;
  return `https://${cafe}.${base}/t/${code}`;
}
