import { redirect } from "next/navigation";
import { forPhone } from "@/components/diner/menu/forPhone";
import ProductPage from "@/components/diner/menu/ProductPage";
import { Help } from "@/components/diner/table/TableFrame";
import { getCurrentTenant } from "@/lib/tenant";
import { readBinding, servingBranch } from "@/modules/branches/context";
import { branchState } from "@/modules/branches/rules";
import { branchCatalogue } from "@/modules/menu/catalogue";
import { inStock, isMerch, mostOf, stockNote } from "@/modules/menu/merch";
import { bagLimit } from "@/modules/orders/cart";

export const dynamic = "force-dynamic";

export default async function ShopItemPage({ params }) {
  const { id } = await params;
  const cafe = await getCurrentTenant();
  const branch = cafe && (await servingBranch(cafe.id, await readBinding(cafe.id)));
  const [item] = cafe ? await branchCatalogue({ tenantId: cafe.id, branchId: branch.id, itemId: id }) : [];
  if (!item) return <Help title="Not in the shop" message="This one isn’t sold here any more." />;
  if (!isMerch(item)) redirect(`/item/${item.id}`);

  const { reason } = branchState(branch);
  return (
    <ProductPage item={forPhone(item)} most={mostOf(item, bagLimit(cafe))} why={reason || (inStock(item) ? null : "Sold out right now.")}>
      <p className="text-[15px] leading-relaxed">
        {inStock(item) && stockNote(item) && <strong className="block text-brand-dark">{stockNote(item)}</strong>}
        Shop items go in a bag of their own. Pick it up at the counter at {branch.name}{branch.address && `, ${branch.address}`}.
      </p>
    </ProductPage>
  );
}
