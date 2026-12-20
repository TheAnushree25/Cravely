import { prisma } from "@/lib/db";
import { cleanEmail } from "@/modules/access/password";
import { logActivity } from "@/modules/activity/service";
import { AppError, text, wholeNumber } from "@/modules/shared/errors";
import { checkFssai, checkPhone, stale } from "./rules";

// The settings that count for the whole café. What a single outlet decides for itself is in
// service.js, and modules/branches/switches.js puts the two together.
const SWITCHES = ["dineInOn", "pickupOn", "qrOn", "aiAssistant", "aiCards", "aiUpsell", "aiCopyOn", "aiImagesOn", "shareEnabled"];
const NUMBERS = {
  cartMaxQty: [1, 20, "The most of one item in an order is a whole number from 1 to 20."],
  cashierDiscountMax: [0, 100, "The discount limit is a whole number from 0 to 100."],
  sharePoints: [1, 1000, "Points for a shared post are a whole number from 1 to 1000."],
};

const view = (t) => ({
  rev: t.settingsRev, storeName: t.storeName || t.name, address: t.address || "", contactPhone: t.contactPhone || "", contactEmail: t.contactEmail || "",
  fssaiLicense: t.fssaiLicense || "", ...Object.fromEntries([...SWITCHES, ...Object.keys(NUMBERS)].map((key) => [key, t[key]])),
});

export const cafeSettings = async (gate) => view(await prisma.tenant.findUnique({ where: { id: gate.tenantId } }));

function clean(body) {
  const data = {};
  const refuse = (message) => { throw new AppError(message); };
  if (body.storeName !== undefined) data.storeName = text(body.storeName, 80) || refuse("Enter the name your guests see.");
  if (body.address !== undefined) data.address = text(body.address, 240) || null;
  if (body.contactEmail !== undefined) data.contactEmail = text(body.contactEmail, 200) ? cleanEmail(body.contactEmail) || refuse("Enter a valid email address.") : null;
  for (const [key, check] of [["contactPhone", checkPhone], ["fssaiLicense", checkFssai]]) {
    if (body[key] === undefined) continue;
    const checked = check(body[key]);
    data[key] = checked.ok ? checked.value || null : refuse(checked.error);
  }
  for (const key of SWITCHES) if (typeof body[key] === "boolean") data[key] = body[key];
  for (const [key, [min, max, message]] of Object.entries(NUMBERS)) if (body[key] !== undefined) data[key] = wholeNumber(body[key], { min, max }) ?? refuse(message);
  return data;
}

export async function saveCafeSettings(gate, { rev, ...body }) {
  const data = clean(body);
  return prisma.$transaction(async (tx) => {
    const before = await tx.tenant.findUnique({ where: { id: gate.tenantId } });
    const saved = await tx.tenant.updateMany({ where: { id: gate.tenantId, settingsRev: wholeNumber(rev, { fallback: -1 }) }, data: { ...data, settingsRev: { increment: 1 } } });
    if (!saved.count) throw stale();
    const cafe = await tx.tenant.findUnique({ where: { id: gate.tenantId } });
    await logActivity({ tx, gate, action: "settings.update", target: "Whole café", meta: { changed: Object.keys(data).filter((key) => before[key] !== cafe[key]) } });
    return view(cafe);
  });
}
