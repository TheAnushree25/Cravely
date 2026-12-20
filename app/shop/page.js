import AppShell from "@/components/AppShell";
import { Empty, LinkButton } from "@/components/console/kit";
import { forPhone } from "@/components/diner/menu/forPhone";
import { PageTop } from "@/components/Header";
import { PhotoCard } from "@/components/ProductCard";
import { getCurrentTenant } from "@/lib/tenant";
import { readBinding, servingBranch } from "@/modules/branches/context";
import { branchCatalogue } from "@/modules/menu/catalogue";
import { inStock, isMerch, stockNote } from "@/modules/menu/merch";

export const dynamic = "force-dynamic";

export default async function ShopPage() {
  const cafe = await getCurrentTenant();
  const branch = cafe && (await servingBranch(cafe.id, await readBinding(cafe.id)));
  const goods = cafe ? (await branchCatalogue({ tenantId: cafe.id, branchId: branch.id })).filter(isMerch) : [];
  const shelf = [...goods.filter(inStock), ...goods.filter((i) => !inStock(i))];
  return (
    <AppShell>
      <main className="px-5 pb-12">
        <PageTop title="Shop" note={shelf.length ? "Order here, pick up at the counter." : undefined} />
        {shelf.length
          ? <div className="mt-6 grid grid-cols-2 gap-x-4 gap-y-8">{shelf.map((i) => <PhotoCard key={i.id} item={forPhone(i)} href={`/shop/${i.id}`} note={stockNote(i)} />)}</div>
          : <Empty title="The shelf is empty right now" action={<LinkButton href="/menu">Browse the menu</LinkButton>} />}
      </main>
    </AppShell>
  );
}
