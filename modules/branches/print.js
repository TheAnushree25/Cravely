import { parseMap } from "@/modules/shared/json";

// How an outlet prints, stored as JSON in Branch.printPrefs. `across` is how many table cards
// stand side by side on an A4 sheet, `mm` how wide the code on each of them is.
export const PAPER = { 80: "80 mm, the usual size", 58: "58 mm, narrow" };
export const CARDS = {
  small: { label: "Small, three across", across: 3, mm: 34 },
  medium: { label: "Medium, two across", across: 2, mm: 45 },
  large: { label: "Large, one across", across: 1, mm: 100 },
};

// Anything missing or unknown becomes the usual choice, for saving as well as for printing.
export function cleanPrint(value) {
  const p = parseMap(value);
  return {
    paper: Number(p.paper) === 58 ? 58 : 80,
    autoKitchen: p.autoKitchen !== false,
    card: typeof p.card === "string" && Object.hasOwn(CARDS, p.card) ? p.card : "medium",
  };
}

export const printPrefs = (branch) => cleanPrint(branch?.printPrefs);
