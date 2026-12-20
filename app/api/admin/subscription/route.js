import { requireStaff } from "@/modules/access/guard";
import { cafePlan } from "@/modules/platform/billing";
import { api } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

export const GET = api(async () => {
  const gate = await requireStaff("subscription");
  return cafePlan(gate.tenantId);
});
