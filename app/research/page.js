import Documents, { platformOnly } from "../guide/Documents";

export const dynamic = "force-dynamic";
export const metadata = { title: "Research | Cravely", robots: { index: false } };

// Every figure here stands in one of the reports, with its source.
const KEY_NUMBERS = `
Each figure comes from one of the reports, where its source is named.

## The market

| | | Report |
|---|---|---|
| Eating out and ordering in, India | ₹5.69 lakh crore in FY24, ₹7.76 lakh crore in FY28 | Market trends |
| Branded coffee outlets | 5,339 in 2025, more than 10,000 by 2030 | Market trends |
| People on WhatsApp in India | More than 850 million | Market trends |
| Raised by food tech, first half of 2025 | $237 million | Market trends |

## What others keep of an order

| | | Report |
|---|---|---|
| Delivery apps | 25 to 35% with fees and tax | Competitors |
| ONDC | 3 to 11% | Competitors |
| Cravely | Nothing, a flat monthly fee | |

## What a till costs one outlet a year

| | | Report |
|---|---|---|
| Budget apps | ₹3,000 to 6,000 | Becoming the till |
| Petpooja | ₹15,000 to 30,000, and 1.5 to 2% of payments | Becoming the till |
| Rista | From ₹16,000 to more than ₹1 lakh, by quote | Becoming the till |
| Posist | ₹47,000 to 70,000 in the first year | Becoming the till |

## What is left of a café's monthly fee

Worked out for about 50 cafés. The assumptions are in the report.

| | | Report |
|---|---|---|
| Starter | ₹4,049 of ₹4,999 | Costs and prices |
| Growth | ₹10,134 of ₹12,999 | Costs and prices |
`;

const DOCS = [
  { id: "key-numbers", title: "Key numbers", about: "The figures we use most, on one page.", text: KEY_NUMBERS },
  { id: "till", title: "Becoming the till", about: "Rista, Petpooja and Posist, and where a café needs something else.", file: "research/pos-deep-dive.md" },
  { id: "unit-economics", title: "Costs and prices", about: "What a café costs us and what it brings.", file: "research/unit-economics.md" },
  { id: "market", title: "Market trends", about: "Coffee, ordering and payments in India in 2026.", file: "research/market-trends-2026.md" },
  { id: "competitors", title: "Competitors", about: "Who else sells ordering to cafés.", file: "research/competitor-analysis-2026.md" },
  { id: "competitor-notes", title: "Competitor notes", about: "What each of them says and charges on their own site.", file: "research/competitor-intel.md" },
  { id: "petpooja", title: "Petpooja", about: "Work with them or against them.", file: "research/petpooja-comparison-and-pivot.md" },
  { id: "gaps", title: "Open gaps", about: "What nobody in India does well yet.", file: "research/foodtech-landscape-and-gaps.md" },
  { id: "voices", title: "What owners say", about: "Café owners and guests in forums and on Reddit.", file: "research/community-sentiment.md" },
  { id: "brand", title: "Name and brand", about: "How we chose a new name, and how we talk to young guests.", file: "research/rebranding-and-genz-strategy.md" },
];

export default async function ResearchPage({ searchParams }) {
  await platformOnly("settings");
  return <Documents title="Research" note="What we know about cafés and the market." home="/research" picture="/img/shoku-cafe-real.webp" docs={DOCS} open={(await searchParams).doc} />;
}
