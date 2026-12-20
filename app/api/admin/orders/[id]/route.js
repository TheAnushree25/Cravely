import { requireStaff } from "@/modules/access/guard";
import { orderDetail } from "@/modules/orders/directory";
import { api } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

export const GET = api(async (_req, params) => orderDetail(await requireStaff("orders.view"), params.id));
