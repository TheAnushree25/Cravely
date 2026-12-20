import { requireStaff } from "@/modules/access/guard";
import { logActivity } from "@/modules/activity/service";
import { invoiceOf } from "@/modules/platform/billing";
import { invoicePdf } from "@/modules/platform/invoicePdf";
import { api } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

export const GET = api(async (req, { id }) => {
  const gate = await requireStaff("subscription");
  const invoice = await invoiceOf(id, gate.tenantId);
  const file = await invoicePdf(invoice);
  await logActivity({ gate, action: "subscription.invoice", target: invoice.no });
  return file;
});
