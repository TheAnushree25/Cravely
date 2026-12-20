import { getCurrentTenant } from "@/lib/tenant";
import { requireStaff } from "@/modules/access/guard";
import { addBanner, listBanners, shownBanners } from "@/modules/menu/banners";
import { api, query, readJson } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

// Guests get the banners that are switched on. The owner gets all of them with ?manage=1.
export const GET = api(async (req) => {
  if (query(req).get("manage") === "1") return listBanners(await requireStaff("marketing"));
  const tenant = await getCurrentTenant();
  return tenant ? shownBanners(tenant.id) : [];
});

export const POST = api(async (req) => addBanner(await requireStaff("marketing"), await readJson(req)));
