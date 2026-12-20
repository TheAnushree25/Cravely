import { prisma } from "@/lib/db";
import { logActivity } from "@/modules/activity/service";
import { stale } from "@/modules/branches/rules";
import { AppError, notFound, wholeNumber } from "@/modules/shared/errors";
import { fingerprint } from "@/modules/shared/idempotency";
import { withLock } from "@/modules/shared/live";
import { cleanAddress, line, pictureOr, refuse } from "./rules";

// The wide pictures at the top of the storefront's menu.

const inOrder = [{ sort: "asc" }, { createdAt: "desc" }];
const fields = ({ title, subtitle, imageUrl, link, active }) => ({ title: title || "", subtitle: subtitle || "", imageUrl, link: link || "", active });
const shape = (b) => ({ id: b.id, rev: fingerprint(fields(b)), ...fields(b) });

export const shownBanners = (tenantId) =>
  prisma.banner.findMany({ where: { tenantId, active: true }, orderBy: inOrder, select: { id: true, title: true, subtitle: true, imageUrl: true, link: true } });

export const listBanners = async (gate) => (await prisma.banner.findMany({ where: { tenantId: gate.tenantId }, orderBy: inOrder })).map(shape);

const changing = (gate, work) => withLock("banners", gate.tenantId, async (tx) => work(tx, await tx.banner.findMany({ where: { tenantId: gate.tenantId }, orderBy: inOrder })));

function clean(form, was) {
  const link = line(form.link, 1000);
  if (!line(form.imageUrl, 10)) refuse("Add the address of the picture.");
  return {
    title: line(form.title, 80) || null, subtitle: line(form.subtitle, 120) || null, active: form.active !== false,
    imageUrl: pictureOr(form.imageUrl, was?.imageUrl),
    link: link ? cleanAddress(link) || refuse("A link is a page of your storefront, like /menu, or an address that starts with https://.") : null,
  };
}

// Puts one banner at a place in the row (1 = first) and numbers all of them again.
async function place(tx, all, id, at) {
  const order = all.map((b) => b.id).filter((x) => x !== id);
  order.splice(wholeNumber(at, { min: 1, max: order.length + 1, fallback: order.length + 1 }) - 1, 0, id);
  for (const [sort, x] of order.entries()) await tx.banner.update({ where: { id: x }, data: { sort } });
}

export const addBanner = (gate, body) => changing(gate, async (tx, all) => {
  if (all.length >= 10) throw new AppError("You have 10 banners, the most there can be. Delete one first.", 409);
  const banner = await tx.banner.create({ data: { ...clean(body), tenantId: gate.tenantId, sort: all.length } });
  await place(tx, all, banner.id, body.place);
  await logActivity({ gate, tx, action: "menu.banner", target: banner.title || "Banner", meta: { added: true } });
  return { id: banner.id };
});

function pick(all, id) {
  const banner = all.find((b) => b.id === id);
  if (!banner) throw notFound("That banner");
  return banner;
}

export const updateBanner = (gate, id, body) => changing(gate, async (tx, all) => {
  const was = pick(all, id);
  if (body.rev !== shape(was).rev) throw stale();
  const banner = await tx.banner.update({ where: { id }, data: clean({ ...fields(was), ...body }, was) });
  if (body.place) await place(tx, all, id, body.place);
  await logActivity({ gate, tx, action: "menu.banner", target: banner.title || "Banner" });
  return { id };
});

export const removeBanner = (gate, id) => changing(gate, async (tx, all) => {
  const banner = pick(all, id);
  await tx.banner.delete({ where: { id } });
  await logActivity({ gate, tx, action: "menu.banner", target: banner.title || "Banner", meta: { removed: true } });
});
