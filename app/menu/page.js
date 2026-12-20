import { redirect } from "next/navigation";
import AppShell from "@/components/AppShell";
import { Empty } from "@/components/console/kit";
import { forPhone } from "@/components/diner/menu/forPhone";
import MenuView from "@/components/diner/menu/MenuView";
import { getHostTenant } from "@/lib/tenant";
import { prisma } from "@/lib/db";
import { readBinding, servingBranch } from "@/modules/branches/context";
import { branchState } from "@/modules/branches/rules";
import { brandView } from "@/modules/branding/service";
import { shownBanners } from "@/modules/menu/banners";
import { branchCatalogue, forGuests } from "@/modules/menu/catalogue";
import { isMerch } from "@/modules/menu/merch";

export const dynamic = "force-dynamic";

export default async function MenuPage({ searchParams }) {
  // Old table stickers point here. The table is only taken after the guest says yes.
  const { table } = await searchParams;
  if (table) redirect(`/table?legacy=${encodeURIComponent(String(table))}`);

  const cafe = await getHostTenant();
  if (!cafe || cafe.status === "suspended") {
    return <AppShell nav={false}><main className="grid min-h-[70vh] place-items-center"><Empty title={`${cafe?.name || "This café"} isn’t taking orders here right now`}>Please ask at the counter.</Empty></main></AppShell>;
  }
  const branch = await servingBranch(cafe.id, await readBinding(cafe.id));
  const [categories, items, banners] = await Promise.all([
    prisma.category.findMany({ where: { tenantId: cafe.id }, select: { id: true, label: true }, orderBy: [{ sort: "asc" }, { label: "asc" }] }),
    branchCatalogue({ tenantId: cafe.id, branchId: branch.id }),
    shownBanners(cafe.id),
  ]);
  return (
    <MenuView brand={brandView(cafe)} categories={categories} banners={banners} closed={branchState(branch).reason}
      items={forGuests(branch, items).filter((i) => !isMerch(i)).map(forPhone)} />
  );
}
