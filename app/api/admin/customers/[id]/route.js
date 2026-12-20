import { requireStaff } from "@/modules/access/guard";
import { customerDetail } from "@/modules/customers/directory";
import { api } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

export const GET = api(async (req, { id }) => customerDetail(await requireStaff("customers.view"), id));
