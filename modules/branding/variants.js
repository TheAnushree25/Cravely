import { parseMap } from "@/modules/shared/json";

// The ready-made looks a café can choose from; components/diner/ThemeSlots.js draws them. Only
// these names are ever stored or used, so a café's settings can't bring in markup or code.
// The first look of each place is the usual one.
export const SLOTS = {
  hero: { label: "Top of the menu", looks: { colour: "Your colour", photo: "A photo", plain: "Just the name" } },
  itemCard: { label: "Items on the menu", looks: { row: "Small picture", photo: "Large picture", text: "No picture" } },
  receiptFooter: { label: "End of the receipt", looks: { thanks: "A thank you", contact: "A thank you, phone and email", plain: "Nothing" } },
  emptyMenu: { label: "Menu with no items", looks: { plain: "A short message", logo: "A message with your logo", contact: "A message with your phone number" } },
};

// Fonts that are really there: the two the app brings along and the phone's own.
export const FONTS = {
  Inter: { label: "Clean", family: "var(--font-sans), system-ui, sans-serif" },
  Fraunces: { label: "Classic, with serifs", family: "var(--font-serif), Georgia, serif" },
  System: { label: "The phone's own", family: "system-ui, sans-serif" },
};

const known = (list, name) => typeof name === "string" && Object.hasOwn(list, name);

export const fontName = (name) => (known(FONTS, name) ? name : "Inter");
export const fontFamily = (name) => FONTS[fontName(name)].family;

// The look of every place. Anything missing, misspelt or damaged is the usual one.
export function themeOf(stored) {
  const saved = parseMap(stored);
  return Object.fromEntries(Object.entries(SLOTS).map(([slot, { looks }]) => [slot, known(looks, saved[slot]) ? saved[slot] : Object.keys(looks)[0]]));
}

// How far apart white and a colour are, from 1 (the same) to 21 (black).
export function contrastWithWhite(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05);
}

// Both colours carry white text and stand as text on white, so both have to be dark enough.
// 4.5 is the usual limit for text that everybody can read.
export function checkColour(value) {
  const hex = String(value ?? "").trim().toLowerCase();
  if (!/^#[0-9a-f]{6}$/.test(hex)) return { ok: false, error: "A colour is written like #761631." };
  if (contrastWithWhite(hex) < 4.5) return { ok: false, error: "White text is hard to read on this colour. Choose a darker one." };
  return { ok: true, value: hex };
}

// A picture on the web, or one that is part of this app.
export function checkLogo(value) {
  const s = String(value ?? "").trim();
  const wrong = { ok: false, error: "Use an address that starts with https://, or a picture in this app like /brand/logo.png." };
  if (!s) return { ok: true, value: "" };
  if (s.length > 300) return { ok: false, error: "That address is too long." };
  if (s.startsWith("/")) return /^(\/[\w-][\w.-]*)+\.(png|jpe?g|webp|svg)$/i.test(s) ? { ok: true, value: s } : wrong;
  try {
    const url = new URL(s);
    return url.protocol === "https:" && url.hostname.includes(".") && !url.username && !url.password ? { ok: true, value: url.href } : wrong;
  } catch { return wrong; }
}
