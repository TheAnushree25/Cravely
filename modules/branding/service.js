import { prisma } from "@/lib/db";
import { logActivity } from "@/modules/activity/service";
import { stale } from "@/modules/branches/rules";
import { AppError, text, wholeNumber } from "@/modules/shared/errors";
import { parseList, parseMap } from "@/modules/shared/json";
import { checkColour, checkLogo, fontName, FONTS, themeOf } from "./variants";

const logoOf = (stored) => checkLogo(parseMap(stored).logo).value || "";

// What every guest page, and the branding screen, knows about a café.
export const brandView = (t) => ({
  name: t.name, brandHex: t.brandHex, darkHex: t.darkHex, font: fontName(t.font), logo: logoOf(t.theme), theme: themeOf(t.theme),
  subdomain: t.slug, storeName: t.storeName, address: t.address, contactPhone: t.contactPhone, contactEmail: t.contactEmail,
  locations: parseList(t.locations).filter((l) => l?.label).slice(0, 20),
  aiAssistant: t.aiAssistant, aiCards: t.aiCards, aiUpsell: t.aiUpsell, aiLoyalty: t.aiLoyalty,
  gstRate: t.gstRate, fssaiLicense: t.fssaiLicense, shareEnabled: t.shareEnabled, sharePoints: t.sharePoints,
  rev: t.settingsRev,
});

function clean(body, before) {
  const data = {};
  const valid = (checked) => {
    if (!checked.ok) throw new AppError(checked.error);
    return checked.value;
  };
  if (body.name !== undefined) {
    data.name = text(body.name, 60);
    if (!data.name) throw new AppError("Enter your brand name.");
  }
  // A café that chose a light colour before there was a check keeps it until it picks another.
  for (const key of ["brandHex", "darkHex"]) if (body[key] !== undefined && body[key] !== before[key]) data[key] = valid(checkColour(body[key]));
  if (body.font !== undefined) {
    if (typeof body.font !== "string" || !Object.hasOwn(FONTS, body.font)) throw new AppError("Choose a font from the list.");
    data.font = body.font;
  }
  // There is no column for the logo: it is kept with the looks.
  if (body.logo !== undefined || body.theme !== undefined) {
    const logo = body.logo === undefined ? logoOf(before.theme) : valid(checkLogo(body.logo));
    data.theme = JSON.stringify({ ...themeOf({ ...parseMap(before.theme), ...parseMap(body.theme) }), ...(logo ? { logo } : {}) });
  }
  return data;
}

export const saveBrand = (gate, { rev, ...body }) => prisma.$transaction(async (tx) => {
  const before = await tx.tenant.findUnique({ where: { id: gate.tenantId } });
  const data = clean(body, before);
  const saved = await tx.tenant.updateMany({ where: { id: gate.tenantId, settingsRev: wholeNumber(rev, { fallback: -1 }) }, data: { ...data, settingsRev: { increment: 1 } } });
  if (!saved.count) throw stale();
  const cafe = await tx.tenant.findUnique({ where: { id: gate.tenantId } });
  await logActivity({ tx, gate, action: "brand.update", target: cafe.name, meta: { changed: Object.keys(data).filter((key) => before[key] !== cafe[key]) } });
  return brandView(cafe);
});
