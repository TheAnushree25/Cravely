import bcrypt from "bcryptjs";

// Passwords and PINs are only ever kept as bcrypt hashes.
export const hashSecret = (value) => bcrypt.hash(String(value), 10);

// The hash of a random value nobody knows. Someone typing an address that has no account is
// compared with this one, so the answer takes just as long as for an account that exists.
const NOBODY = "$2a$10$QlzM9k0fNE/bRm10w/mEYeAYzdU0qodIvUP/soRAJdby42xUAAwrq";
const isHash = (h) => typeof h === "string" && /^\$2[aby]\$\d\d\$[./A-Za-z0-9]{53}$/.test(h);

export async function secretMatches(value, hash) {
  const real = isHash(hash);
  const same = await bcrypt.compare(String(value ?? ""), real ? hash : NOBODY);
  return real && same;
}
