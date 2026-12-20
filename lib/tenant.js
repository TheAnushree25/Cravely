import { headers } from "next/headers";
import * as React from "react";
import { prisma } from "./db";
import { cafeSlugFromHost, envBaseDomain, parseHost, RESERVED as HOST_RESERVED } from "@/modules/access/hosts";

export const RESERVED = HOST_RESERVED;
export const BASE_DOMAIN = envBaseDomain();
export const DEFAULT_TENANT_SLUG = process.env.DEFAULT_TENANT_SLUG || "cbtl";

export const slugFromHost = (host) => cafeSlugFromHost(host);

// Remembers an answer for one request. Plain React, in the tests, doesn't have it.
const cache = React.cache || ((work) => work);

export const getTenantBySlug = cache(async (slug) =>
  slug ? prisma.tenant.findUnique({ where: { slug } }) : null
);

// The café whose address is open, whatever state it is in. Only for the café's own team.
// The slug comes from the address itself and never from a header a visitor could send.
export const getHostTenant = cache(async () => {
  const h = await headers();
  const { kind, slug } = parseHost(h.get("host"));
  return kind === "cafe" || kind === "demo" ? getTenantBySlug(slug) : null;
});

// The café a guest is ordering from. A suspended one isn't there.
export const getCurrentTenant = cache(async () => {
  const tenant = await getHostTenant();
  return tenant && tenant.status !== "suspended" ? tenant : null;
});

export async function requireServingTenant() {
  const tenant = await getCurrentTenant();
  if (!tenant) {
    const err = new Error("This café is not available.");
    err.status = 404;
    throw err;
  }
  return tenant;
}
