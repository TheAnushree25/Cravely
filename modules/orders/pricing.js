// Versioned pricing. Live cafés keep atlas-v1 until the finance owner approves a switch.
import { rupeesToPaise } from "@/modules/shared/money";

export const ATLAS_V1 = "atlas-v1";
export const SHOKU_V1 = "shoku-v1";

function gstSplitAtlas(taxRupees) {
  const cgst = Math.floor((taxRupees || 0) / 2);
  return { cgst, sgst: (taxRupees || 0) - cgst };
}

function gstSplitShoku(taxPaise) {
  const cgstPaise = Math.ceil((taxPaise || 0) / 2);
  return { cgstPaise, sgstPaise: (taxPaise || 0) - cgstPaise };
}

// Atlas live policy: tax on original subtotal, reward rounded in rupees, odd rupee to SGST.
export function priceAtlasV1({ lines, gstRatePct = 5, appRewardPct = 5, source = "app", discountRupees = 0, loyaltyRupees = 0 }) {
  const subtotal = lines.reduce((s, l) => s + l.unit * l.qty, 0);
  const tax = Math.round((subtotal * gstRatePct) / 100);
  const reward = source === "app" ? Math.round(subtotal * (appRewardPct / 100)) : 0;
  const { cgst, sgst } = gstSplitAtlas(tax);
  const total = Math.max(0, subtotal + tax - reward - discountRupees - loyaltyRupees);
  return {
    version: ATLAS_V1,
    subtotal, tax, reward, discount: discountRupees, loyaltyDiscount: loyaltyRupees, total, cgst, sgst,
    subtotalPaise: rupeesToPaise(subtotal),
    taxPaise: rupeesToPaise(tax),
    rewardPaise: rupeesToPaise(reward),
    discountPaise: rupeesToPaise(discountRupees),
    loyaltyDiscountPaise: rupeesToPaise(loyaltyRupees),
    totalPaise: rupeesToPaise(total),
    cgstPaise: rupeesToPaise(cgst),
    sgstPaise: rupeesToPaise(sgst),
  };
}

// The part of a price that is stored with the order, in rupees and to the paisa.
const AMOUNTS = ["subtotal", "tax", "reward", "discount", "loyaltyDiscount", "total", "cgst", "sgst"];
export const amountsOf = (price) => Object.fromEntries(AMOUNTS.flatMap((k) => [[k, price[k]], [`${k}Paise`, price[`${k}Paise`]]]));

// Shoku comparison fixture: floor reward in paise, tax after reward, odd paise to CGST.
export function priceShokuV1({ lines, gstRatePct = 5, appRewardPct = 5, source = "app" }) {
  const subtotalPaise = lines.reduce((s, l) => s + l.unitPaise * l.qty, 0);
  const rewardPaise = source === "app" && appRewardPct > 0 ? Math.floor((subtotalPaise * appRewardPct) / 100) : 0;
  const taxableBasePaise = Math.max(0, subtotalPaise - rewardPaise);
  const taxPaise = Math.round((taxableBasePaise * gstRatePct) / 100);
  const { cgstPaise, sgstPaise } = gstSplitShoku(taxPaise);
  const totalPaise = Math.max(0, taxableBasePaise + taxPaise);
  return { version: SHOKU_V1, subtotalPaise, rewardPaise, taxableBasePaise, taxPaise, cgstPaise, sgstPaise, totalPaise };
}

export function priceOrder(input, version = ATLAS_V1) {
  return version === SHOKU_V1 ? priceShokuV1(input) : priceAtlasV1(input);
}
