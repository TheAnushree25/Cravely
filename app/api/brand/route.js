import { getCurrentTenant } from "@/lib/tenant";
import { requireStaff } from "@/modules/access/guard";
import { brandView, saveBrand } from "@/modules/branding/service";
import { api, readJson } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

// Public: every guest page takes its name, colours and contact details from here.
export const GET = api(async () => {
  const tenant = await getCurrentTenant();
  return tenant ? brandView(tenant) : {};
});

export const PUT = api(async (req) => saveBrand(await requireStaff("brand"), await readJson(req)));
