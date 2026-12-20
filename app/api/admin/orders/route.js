import { requireStaff } from "@/modules/access/guard";
import { listOrders } from "@/modules/orders/directory";
import { api, query } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

export const GET = api(async (req) => {
  const gate = await requireStaff("orders.view");
  return listOrders(gate, Object.fromEntries(query(req)));
});
