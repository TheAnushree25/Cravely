import { prisma } from "@/lib/db";
import { sharedLimit } from "@/lib/rateLimit";
import { logActivity } from "@/modules/activity/service";
import { AppError, notFound, wholeNumber } from "@/modules/shared/errors";

function cleanCode(value) {
  const code = String(value ?? "").trim().toUpperCase();
  if (!/^[A-Z0-9]{3,20}$/.test(code)) throw new AppError("A code is 3 to 20 letters and digits, without spaces.");
  return code;
}

function cleanPercent(value) {
  const percent = wholeNumber(value ?? "", { min: 1, max: 100 });
  if (percent === null) throw new AppError("Enter a percentage from 1 to 100.");
  return percent;
}

const said = ({ percent, active }) => ({ percent, state: active ? "On" : "Off" });

export async function listOffers(gate) {
  const { tenantId } = gate;
  const [offers, used] = await Promise.all([
    prisma.discount.findMany({ where: { tenantId }, orderBy: [{ active: "desc" }, { createdAt: "desc" }], select: { id: true, code: true, percent: true, active: true } }),
    prisma.$queryRaw`
      select upper(o."discountCode") as "code", count(*)::int as "times" from "Order" o
      where o."tenantId" = ${tenantId} and o."discountCode" <> '' and o."paymentStatus" = 'paid' and o."status" <> 'cancelled' and o."voidedAt" is null
      group by 1`,
  ]);
  return { rows: offers.map((o) => ({ ...o, used: used.find((u) => u.code === o.code.toUpperCase())?.times || 0 })) };
}

export async function addOffer(gate, body) {
  const code = cleanCode(body.code), percent = cleanPercent(body.percent), active = body.active !== false;
  try {
    return await prisma.$transaction(async (tx) => {
      const made = await tx.discount.create({ data: { tenantId: gate.tenantId, code, percent, active } });
      await logActivity({ gate, tx, action: "offer.create", target: code, meta: said(made) });
      return { id: made.id };
    });
  } catch (e) {
    if (e.code === "P2002") throw new AppError(`You already have an offer called ${code}.`, 409);
    throw e;
  }
}

async function mine(gate, id) {
  const offer = await prisma.discount.findFirst({ where: { id: String(id), tenantId: gate.tenantId } });
  if (!offer) throw notFound("That offer");
  return offer;
}

// `seen` is what the owner was looking at, so two people can't undo each other unnoticed.
export async function changeOffer(gate, id, body) {
  const offer = await mine(gate, id), next = { percent: cleanPercent(body.percent), active: body.active === true };
  await prisma.$transaction(async (tx) => {
    const saved = await tx.discount.updateMany({ where: { id: offer.id, percent: wholeNumber(body.seen?.percent, { fallback: -1 }), active: body.seen?.active === true }, data: next });
    if (!saved.count) throw new AppError("This offer was just changed somewhere else. Open it again to see the latest.", 409);
    await logActivity({ gate, tx, action: "offer.update", target: offer.code, meta: said(next) });
  });
  return { ok: true };
}

export async function removeOffer(gate, id) {
  const offer = await mine(gate, id);
  await prisma.$transaction(async (tx) => {
    if (!(await tx.discount.deleteMany({ where: { id: offer.id } })).count) throw notFound("That offer");
    await logActivity({ gate, tx, action: "offer.delete", target: offer.code });
  });
  return { ok: true };
}

// For the checkout. Every "no" sounds the same, and nobody gets to try codes all day. Guests
// in the café share one address, so the limit leaves room for a full house.
export async function checkOffer({ tenantId, ip, code }) {
  const limit = await sharedLimit(`offer:${tenantId}:${ip}`, { limit: 60, windowMs: 600_000 });
  if (!limit.ok) throw new AppError("Too many tries. Wait a few minutes and try again.", 429);
  const typed = String(code ?? "").trim().toUpperCase().slice(0, 60);
  const offer = typed && (await prisma.discount.findFirst({ where: { tenantId, code: typed, active: true }, select: { code: true, percent: true } }));
  return offer ? { valid: true, ...offer } : { valid: false };
}
