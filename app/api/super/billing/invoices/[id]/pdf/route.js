import { recordAudit } from "@/lib/audit";
import { requirePlatform } from "@/modules/access/guard";
import { invoiceOf } from "@/modules/platform/billing";
import { invoicePdf } from "@/modules/platform/invoicePdf";
import { api } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

export const GET = api(async (req, { id }) => {
  const { person } = await requirePlatform("billing");
  const invoice = await invoiceOf(id);
  const file = await invoicePdf(invoice);
  await recordAudit({ person, action: "billing.pdf", target: invoice.no, tenantId: invoice.tenantId });
  return file;
});
