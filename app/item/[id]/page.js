import { redirect } from "next/navigation";
import Alternatives from "@/components/diner/menu/Alternatives";
import { forPhone } from "@/components/diner/menu/forPhone";
import ProductPage from "@/components/diner/menu/ProductPage";
import { Help } from "@/components/diner/table/TableFrame";
import { lighterSwap, nutritionKnown, substitutesFor } from "@/lib/foodIntel";
import { getCurrentTenant } from "@/lib/tenant";
import { readBinding, servingBranch } from "@/modules/branches/context";
import { branchState } from "@/modules/branches/rules";
import { branchCatalogue } from "@/modules/menu/catalogue";
import { isMerch } from "@/modules/menu/merch";
import { bagLimit } from "@/modules/orders/cart";

export const dynamic = "force-dynamic";

// Only what the café has filled in. A number that was never given is left out, not zero.
function factsOf(item) {
  const numbers = [["kcal", " kcal"], ["protein", " g protein"], ["sugar", " g sugar"], ["caffeine", " mg caffeine"]].filter(([k]) => item[k] > 0).map(([k, unit]) => item[k] + unit);
  return [
    ["Allergens", item.allergens?.length ? item.allergens.join(", ") : "Not listed. Please ask the team before you order."],
    ["Made with", (item.ingredients || []).join(", ")],
    ["Origin", item.origin],
    ["Tip", item.aiTip],
    ["In one serving", nutritionKnown(item) || item.caffeine > 0 ? numbers.join(", ") : ""],
  ].filter(([, value]) => value);
}

export default async function ItemPage({ params }) {
  const { id } = await params;
  const cafe = await getCurrentTenant();
  const branch = cafe && (await servingBranch(cafe.id, await readBinding(cafe.id)));
  const items = cafe ? await branchCatalogue({ tenantId: cafe.id, branchId: branch.id }) : [];
  const item = items.find((i) => i.id === id);
  if (!item) return <Help title="Not on the menu" message="This one isn’t sold here any more." />;
  if (isMerch(item)) redirect(`/shop/${item.id}`);

  const phone = forPhone(item);
  const { reason } = branchState(branch);
  const lighter = cafe.aiCards && item.available ? lighterSwap(item, items) : null;
  return (
    <ProductPage item={phone} most={bagLimit(cafe)} why={reason || (item.available ? null : `Sold out right now. ${phone.back}`)}>
      {!item.available && <Alternatives title="You could have instead" items={substitutesFor(item, items, 3).map(forPhone)} />}
      {cafe.aiCards ? (
        <dl className="divide-y divide-line/60 text-[15px]">
          {factsOf(item).map(([label, value]) => <div key={label} className="py-3.5"><dt className="text-[13px] text-muted">{label}</dt><dd className="mt-0.5 leading-relaxed">{value}</dd></div>)}
        </dl>
      ) : <p className="text-[15px] text-muted">Allergies? Please ask the team before you order.</p>}
      {lighter && <Alternatives title="A lighter choice" items={[forPhone(lighter)]} notes={{ [lighter.id]: `${lighter.sugar} g sugar instead of ${item.sugar} g` }} />}
    </ProductPage>
  );
}
