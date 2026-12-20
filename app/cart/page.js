import { forPhone } from "@/components/diner/menu/forPhone";
import BagView from "@/components/diner/orders/BagView";
import { getCurrentTenant } from "@/lib/tenant";
import { orderable } from "@/lib/foodIntel";
import { readBinding, servingBranch } from "@/modules/branches/context";
import { branchCatalogue } from "@/modules/menu/catalogue";
import { bagOf } from "@/modules/menu/merch";

export const dynamic = "force-dynamic";

export default async function CartPage({ searchParams }) {
  const bag = bagOf((await searchParams).bag);
  const cafe = await getCurrentTenant();
  const pairs = cafe?.aiUpsell && bag === "food";
  const branch = pairs && (await servingBranch(cafe.id, await readBinding(cafe.id)));
  const items = pairs ? orderable(await branchCatalogue({ tenantId: cafe.id, branchId: branch.id })) : [];
  return <BagView key={bag} bag={bag} items={items.map(forPhone)} />;
}
