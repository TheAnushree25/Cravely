// What the customer screens, the download and their queries agree on. Nothing here needs the
// database, so the screens can use it too.

// Guests who only gave a phone number have a made-up address in its place (lib/otp.js).
const MADE_UP = "@phone.shoku";
export const realEmail = (email) => (!email || email.endsWith(MADE_UP) ? "" : email);

// Enough for a manager to recognise a guest, not enough to write to them.
export const maskPhone = (phone) => (phone ? `•••• ${String(phone).slice(-4)}` : "");
export function maskEmail(email) {
  const [name, host] = realEmail(email).split("@");
  return host ? `${[...name][0]}•••@${host}` : "";
}

export const SORTS = { recent: "Last visit", spend: "Highest spend", points: "Most points", name: "Name" };

// The points a tier covers: from its own threshold up to the next one. The lowest tier also
// holds everybody below it.
export function tierRange(tiers, name) {
  const sorted = [...tiers].sort((a, b) => a.min - b.min), i = sorted.findIndex((t) => t.name === name);
  return i < 0 ? null : { from: i ? sorted[i].min : null, below: sorted[i + 1]?.min ?? null };
}

const SAID = { sale: "Earned on an order", void: "Bill voided", opening: "Opening balance" };
export const ledgerWords = (reason) => SAID[reason] || `${reason.charAt(0).toUpperCase()}${reason.slice(1)}`;
