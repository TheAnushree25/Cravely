import { prisma } from "@/lib/db";
import { recordAudit } from "@/lib/audit";
import { DEFAULT_TIERS } from "@/lib/loyalty";
import { STARTER_CATEGORIES, STARTER_ITEMS } from "@/lib/starterMenu";
import { cafeOrigin } from "@/modules/access/hosts";
import { ensureDefaultBranch } from "@/modules/branches/service";
import { insertMenuRows, readMenuRows } from "@/modules/menu/import";
import { dietOf } from "@/modules/menu/rules";
import { platformCan } from "@/modules/access/rules";
import { AppError, text } from "@/modules/shared/errors";
import { withIdempotency } from "@/modules/shared/idempotency";
import { issueInvite } from "@/modules/staff/invitations";
import { newQrCode } from "@/modules/tables/codes";
import { cleanSlug, readNewCafe, slugProblem, wrong } from "./cafeRules";
import { winLead } from "./leads";
import { platformSettings } from "./settings";
import { startSubscription } from "./subscriptions";

// Setting up a café, from the first question to the owner's link.

const TAKEN = "Another café already has that address. Choose another.";

export const ownerLink = (slug, host, token) => `${cafeOrigin(slug, host)}/api/admin/invitation/open?token=${token}`;

// What the form needs to begin: plans, usual values, the ending of every café's address and,
// when the café comes from a lead, what we already know.
const ofLead = { id: true, cafe: true, name: true, email: true, phone: true, city: true, stage: true, tenantId: true };

export async function setupOptions(person, leadId, host) {
  const [{ newCafe }, plans, lead] = await Promise.all([
    platformSettings(),
    prisma.plan.findMany({ where: { active: true }, orderBy: [{ sort: "asc" }, { code: "asc" }], select: { code: true, name: true, price: true } }),
    leadId && platformCan(person.role, "leads") ? prisma.lead.findUnique({ where: { id: String(leadId) }, select: ofLead }) : null,
  ]);
  const [before, after] = cafeOrigin("~", host).split("~");
  return {
    plans, planCode: plans.some((p) => p.code === newCafe.planCode) ? newCafe.planCode : plans[0]?.code || "", trialDays: newCafe.trialDays,
    address: { before, after: after ?? "" }, starter: STARTER_ITEMS.length, lead,
  };
}

// Asked while the address is being typed. Setting the café up asks again.
export async function checkSlug(value) {
  const slug = cleanSlug(value);
  const problem = slugProblem(slug) || ((await prisma.tenant.count({ where: { slug } })) ? TAKEN : null);
  return { slug, problem };
}

async function addStarterMenu(tx, tenantId) {
  const id = (key) => `${tenantId}-${key}`;
  const labels = Object.fromEntries(STARTER_CATEGORIES.map((c) => [c.key, c.label]));
  await tx.category.createMany({ data: STARTER_CATEGORIES.map((c) => ({ id: id(c.key), tenantId, key: c.key, label: c.label, sort: c.sort })) });
  // The sample list carries made-up ratings. A café that nobody has rated yet has none.
  await tx.item.createMany({
    data: STARTER_ITEMS.map((i, sort) => ({
      id: id(i.k), tenantId, categoryId: id(i.catKey), name: i.name, price: i.price, pricePaise: i.price * 100, img: i.img, desc: i.desc, veg: i.veg,
      kcal: i.kcal, caffeine: i.caffeine, protein: i.protein, sugar: i.sugar, signature: !!i.signature, origin: i.origin || "", aiTip: i.aiTip || "", sort,
      ingredients: JSON.stringify(i.ingredients || []), allergens: JSON.stringify(i.allergens || []), tags: JSON.stringify(i.tags || []),
      sizes: JSON.stringify(i.sizes || [{ name: "Regular", price: i.price }]),
      diet: JSON.stringify(dietOf({ ...i, type: "food", diet: [], ingredients: i.ingredients || [] }, labels[i.catKey])),
    })),
  });
  await tx.reward.create({ data: { tenantId, title: "Free Café Latte", type: "freeItem", cost: 150, itemId: id("cafe-latte"), itemName: "Café Latte" } });
  return STARTER_ITEMS.length;
}

async function create(tx, person, spec, rows, defaults) {
  if (await tx.tenant.count({ where: { slug: spec.slug } })) throw wrong("slug", TAKEN, 409);
  const { id: tenantId, slug, name } = await tx.tenant.create({
    data: {
      name: spec.name, storeName: spec.name, slug: spec.slug, address: spec.address || null, brandHex: spec.brandHex, darkHex: spec.darkHex,
      status: "onboarding", gstRate: defaults.gstRate, loyaltyEarnRate: defaults.loyaltyEarnRate, tiers: JSON.stringify(DEFAULT_TIERS),
    },
  });
  const outlet = await ensureDefaultBranch(tenantId, tx);
  const table = (_, i) => ({ tenantId, branchId: outlet.id, label: `T${i + 1}`, qrCode: newQrCode(), legacyQrAllowed: false, sort: i });
  await tx.table.createMany({ data: Array.from({ length: spec.tables }, table) });
  await tx.reward.create({ data: { tenantId, title: "₹75 off your order", type: "discount", cost: 200, amount: 75, amountPaise: 7500 } });

  let dishes = 0;
  if (spec.menu === "starter") dishes = await addStarterMenu(tx, tenantId);
  if (spec.menu === "csv") dishes = (await insertMenuRows(tx, { tenantId, branchIds: [outlet.id], rows })).created;

  await startSubscription(tx, { tenantId, planCode: spec.planCode, cycle: spec.cycle, trialDays: spec.trialDays, person });
  const owner = await tx.user.create({ data: { tenantId, email: spec.ownerEmail, name: spec.ownerName, role: "owner", password: "", staffStatus: "invited" } });
  if (spec.leadId) await winLead(tx, person, spec.leadId, { id: tenantId, name });
  const meta = { name, plan: spec.planCode, menu: spec.menu, dishes, tables: spec.tables, ...(spec.leadId ? { lead: spec.leadId } : {}) };
  await recordAudit({ tx, person, action: "tenant.create", target: slug, tenantId, meta });
  return { id: tenantId, slug, name, ownerId: owner.id };
}

// Everything a café needs, or nothing at all. `body.key` comes from the form: when an answer
// gets lost and the form is sent again, the same café comes back with a fresh link.
export async function provisionCafe(person, body, host) {
  const spec = readNewCafe(body);
  if (spec.leadId && !platformCan(person.role, "leads", true)) throw new AppError("Your role can't change leads.", 403);
  const { rows, problems } = spec.menu === "csv" ? readMenuRows(spec.csv) : { rows: [] };
  if (spec.menu === "csv" && !rows.length) throw wrong("menu", problems[0]?.text || "There is no dish in that file.");
  const { newCafe: defaults } = await platformSettings();

  let token = null;
  const once = { tenantId: null, scope: "platform", actorKey: person.id, operation: "cafe.create", key: text(body.key, 64), payload: spec };
  const cafe = await withIdempotency(once, async (tx) => {
    const made = await create(tx, person, spec, rows, defaults);
    token = await issueInvite(tx, { userId: made.ownerId, createdBy: person.id });
    return made;
  }).catch((e) => {
    // Two people took the same address in the same second. The database let one of them in.
    throw e?.code === "P2002" && String(e.meta?.target).includes("slug") ? wrong("slug", TAKEN, 409) : e;
  });

  token ||= await prisma.$transaction(async (tx) => {
    if (!(await tx.user.count({ where: { id: cafe.ownerId, staffStatus: "invited" } }))) return null;
    await recordAudit({ tx, person, action: "tenant.owner_link", target: cafe.slug, tenantId: cafe.id, meta: { again: true } });
    return issueInvite(tx, { userId: cafe.ownerId, createdBy: person.id });
  });
  return { id: cafe.id, name: cafe.name, url: cafeOrigin(cafe.slug, host), owner: spec.ownerName, link: token && ownerLink(cafe.slug, host, token) };
}
