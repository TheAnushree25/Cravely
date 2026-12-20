import { AppError, text, wholeNumber } from "@/modules/shared/errors";

// The limits of points, tiers and rewards. The screen and the server check with the same rules.

export const MOST_TIERS = 6;

// The same sum that is used when a bill is paid.
export const pointsFor = (rupees, rate) => Math.floor((rupees * rate) / 100);

export function cleanRate(value) {
  const rate = wholeNumber(value ?? "", { min: 0, max: 100 });
  if (rate === null) throw new AppError("Points for ₹100 are a whole number from 0 to 100.");
  return rate;
}

export function cleanTiers(list) {
  if (!Array.isArray(list) || !list.length) throw new AppError("Keep at least one tier.");
  if (list.length > MOST_TIERS) throw new AppError(`Use ${MOST_TIERS} tiers at most.`);
  const tiers = list.map((t) => ({ name: text(t?.name, 20), min: wholeNumber(t?.min ?? "") }));
  tiers.forEach(({ name, min }, i) => {
    const below = tiers[i - 1];
    if (!name) throw new AppError("Give every tier a name.");
    if (min === null) throw new AppError(`Enter the points for ${name} as a whole number.`);
    if (!below && min !== 0) throw new AppError("The first tier starts at 0 points, so every guest has one.");
    if (below && min <= below.min) throw new AppError(`${name} has to start above ${below.min} points, where ${below.name} starts.`);
    if (tiers.findIndex((t) => t.name.toLowerCase() === name.toLowerCase()) !== i) throw new AppError(`Two tiers are called ${name}.`);
  });
  return tiers;
}

export function cleanReward(body) {
  const { type } = body, cost = wholeNumber(body.cost ?? "", { min: 1, max: 100_000 });
  if (!["discount", "freeItem"].includes(type)) throw new AppError("Choose what the guest gets.");
  const amount = type === "discount" ? wholeNumber(body.amount ?? "", { min: 1, max: 10_000 }) : 0;
  if (amount === null) throw new AppError("Enter how many rupees come off, from 1 to 10,000.");
  if (cost === null) throw new AppError("Enter how many points it costs, from 1 to 1,00,000.");
  return { type, cost, amount, amountPaise: amount * 100, title: text(body.title, 60), active: body.active !== false };
}
