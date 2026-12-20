import { api } from "@/modules/shared/http";
import { notFound } from "@/modules/shared/errors";
import { pdfResponse } from "@/modules/shared/pdf";
import { currentDiner } from "@/modules/access/guard";
import { authorizeOrder } from "@/modules/tracking/access";
import { receiptView } from "@/modules/orders/receipt";
import { receiptPdf } from "@/modules/orders/receiptPdf";
import { getCurrentTenant } from "@/lib/tenant";

export const dynamic = "force-dynamic";

// The file is made new each time and never kept, so it always says what is true now.
export const GET = api(async (_req, params) => {
  const tenant = await getCurrentTenant();
  const diner = tenant && (await currentDiner(tenant.id));
  const order = tenant && (await authorizeOrder({ tenantId: tenant.id, orderId: params.id, userId: diner?.id, purpose: "receipt" }));
  if (!order) throw notFound("That receipt");
  const receipt = receiptView(order, tenant);
  return pdfResponse(await receiptPdf(receipt), `${receipt.title} ${receipt.orderNo}`);
});
