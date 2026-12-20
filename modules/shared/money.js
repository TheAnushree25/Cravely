// Integer money. New calculations use paise. Display still accepts rupees.

export const PAISE = 100;

export function rupeesToPaise(rupees) {
  if (!Number.isInteger(rupees)) throw new Error("Rupee amounts must be whole numbers.");
  const paise = rupees * PAISE;
  if (!Number.isSafeInteger(paise)) throw new Error("Amount overflow.");
  return paise;
}

export function paiseToRupeesExact(paise) {
  if (!Number.isInteger(paise) || paise % PAISE !== 0) return null;
  return paise / PAISE;
}

export function formatPaise(paise) {
  const sign = paise < 0 ? "-" : "";
  const abs = Math.abs(paise);
  const rupees = Math.floor(abs / PAISE);
  const rest = abs % PAISE;
  const body = rest === 0 ? rupees.toLocaleString("en-IN") : `${rupees.toLocaleString("en-IN")}.${String(rest).padStart(2, "0")}`;
  return `${sign}₹${body}`;
}

export function assertPaise(value, label = "amount") {
  if (!Number.isInteger(value)) throw new Error(`${label} must be an integer paise amount.`);
  return value;
}
