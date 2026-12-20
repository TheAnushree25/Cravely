import { getHostTenant } from "@/lib/tenant";
import { AppError } from "@/modules/shared/errors";
import { api } from "@/modules/shared/http";
import { finishInvitation } from "@/modules/staff/invitationPage";

export const dynamic = "force-dynamic";

export const POST = api(async (req) => {
  const cafe = await getHostTenant();
  if (!cafe) throw new AppError("Not found.", 404);
  return finishInvitation(req, { page: "/admin/invitation", signIn: "/admin/login", tenantId: cafe.id });
});
