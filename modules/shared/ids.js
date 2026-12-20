import crypto from "crypto";

// Secret for a private link (bookings, invites, order tracking).
export const newToken = (bytes = 24) => crypto.randomBytes(bytes).toString("base64url");

export const hashToken = (token) => crypto.createHash("sha256").update(String(token)).digest("hex");

// Short code people read out loud, so no letters or digits that look alike.
const CLEAR = "ABCDEFGHJKMNPQRTUVWXY346789";
export function shortCode(length = 5) {
  let s = "";
  for (let i = 0; i < length; i++) s += CLEAR[crypto.randomInt(CLEAR.length)];
  return s;
}
