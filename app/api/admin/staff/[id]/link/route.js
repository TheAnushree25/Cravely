import { requireStaff } from "@/modules/access/guard";
import { api } from "@/modules/shared/http";
import { inviteLink } from "@/modules/staff/links";
import { newLink } from "@/modules/staff/service";

export const dynamic = "force-dynamic";

export const POST = api(async (req, { id }) => {
  const gate = await requireStaff("staff.invite.cashier");
  return inviteLink(req, await newLink(gate, id));
});
