// One rule for every password typed into the app: guests, café staff, café owners and the
// platform team. Plain functions without any server code, so a page can say what is wrong
// before the form is sent; the server checks again.

export const PASSWORD_MIN = 8;

// bcrypt only reads the first 72 bytes. Longer ones are refused instead of being cut off
// without a word.
const MAX_BYTES = 72;

export const PASSWORD_PROBLEMS = {
  short: `Use at least ${PASSWORD_MIN} characters.`,
  long: "That password is too long. Use up to 72 characters.",
  odd: "That password has characters that can't be typed again. Please choose another.",
  easy: "That password is too easy to guess. Please choose another.",
  email: "Don't use your email address as the password.",
};

const EASY = new Set([
  "password", "password1", "password12", "password123", "passw0rd", "p@ssw0rd", "p@ssword", "12345678", "123456789",
  "1234567890", "12341234", "87654321", "11223344", "11111111", "00000000", "qwertyui", "qwertyuiop", "qwerty123",
  "1q2w3e4r", "1qaz2wsx", "abcd1234", "abc12345", "abcdefgh", "a1b2c3d4", "iloveyou", "sunshine", "football",
  "cricket1", "india123", "welcome1", "welcome123", "admin123", "admin1234", "administrator", "letmein1", "changeme",
  "test1234", "coffee123", "cafe1234", "cravely1", "cravely123", "shoku123",
]);

// What is wrong with it (a key of PASSWORD_PROBLEMS), or null when it's fine.
export function passwordProblem(value, { email = "" } = {}) {
  if (typeof value !== "string" || [...value].length < PASSWORD_MIN) return "short";
  if (new TextEncoder().encode(value).length > MAX_BYTES) return "long";
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(value)) return "odd";
  const plain = value.trim().toLowerCase();
  if (EASY.has(plain) || /^(.)\1+$/.test(plain) || !plain) return "easy";
  const address = String(email).trim().toLowerCase();
  if (address && (plain === address || (address.split("@")[0].length >= 4 && plain === address.split("@")[0]))) return "email";
  return null;
}

// Good enough to catch a typing mistake; whether the address exists only a message can tell.
export function cleanEmail(value) {
  const s = String(value ?? "").trim().toLowerCase();
  return s.length <= 190 && /^[^\s@<>"',;:\\]+@[^\s@<>"',;:\\]+\.[a-z0-9-]{2,}$/.test(s) ? s : null;
}
