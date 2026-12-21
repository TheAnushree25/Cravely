import { DEMO_COOKIE, selectedSlug } from "@/modules/access/demo";
import { cookies, headers } from "next/headers";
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
// Dedicated café domains always win over any demo preference.
export const getHostTenant = cache(async () => {
  const h = await headers();
  const host = h.get("host");
  const choice = parseHost(host).kind === "demo" ? (await cookies()).get(DEMO_COOKIE)?.value : undefined;
  return getTenantBySlug(selectedSlug(host, choice));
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
