import { getCurrentTenant } from "@/lib/tenant";
import { resolveScan } from "@/modules/tables/binding";
import ScanConfirmation from "@/components/diner/table/ScanConfirmation";

export const dynamic = "force-dynamic";

export default async function ScanPage({ params }) {
  const { code } = await params;
  const tenant = await getCurrentTenant();
  let scan = null;
  let error = null;
  try {
    scan = await resolveScan({ tenant, code });
  } catch (e) {
    error = e.status === 404 ? e.message : "We couldn’t check this code. Try scanning again or ask a member of staff.";
  }
  return <ScanConfirmation scan={scan} error={error} code={code} />;
}
