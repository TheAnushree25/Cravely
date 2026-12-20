import { requireStaff } from "@/modules/access/guard";
import { api, readJson } from "@/modules/shared/http";
import { inviteLink } from "@/modules/staff/links";
import { directory, invite } from "@/modules/staff/service";

export const dynamic = "force-dynamic";

export const GET = api(async () => directory(await requireStaff("staff.view")));

export const POST = api(async (req) => {
  const gate = await requireStaff("staff.invite.cashier");
  return inviteLink(req, await invite(gate, await readJson(req)));
});
