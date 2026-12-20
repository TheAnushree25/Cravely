import { findOrCreatePhoneUser, normalizePhone } from "@/lib/otp";
import { clientIp, sharedLimit } from "@/lib/rateLimit";
import { getCurrentTenant } from "@/lib/tenant";
import { currentDiner } from "@/modules/access/guard";
import { ensureDeviceKey, readBinding, servingBranch } from "@/modules/branches/context";
import { bagOf } from "@/modules/menu/merch";
import { AppError, text } from "@/modules/shared/errors";
import { getOrCreateCart } from "./cart";

// Who is ordering, where, and what is in the bag. Shop goods are never tied to a table.
export async function openBag(bag) {
  const tenant = await getCurrentTenant();
  if (!tenant) throw new AppError("This café is not available.", 404);
  const [table, diner, deviceKey] = await Promise.all([readBinding(tenant.id), currentDiner(tenant.id), ensureDeviceKey()]);
  const branch = await servingBranch(tenant.id, table);
  const kind = bagOf(bag);
  const cart = await getOrCreateCart({ tenantId: tenant.id, branchId: branch.id, deviceKey, userId: diner?.id, bag: kind });
  return { tenant, branch, diner, deviceKey, cart, binding: kind === "shop" ? null : table };
}

// Somebody ordering with just a mobile number. A number that belongs to a real account has to
// sign in: typing a stranger's number must not put orders or points on their account.
export async function guestBuyer(req, { tenant, deviceKey }, guest) {
  const phone = normalizePhone(guest?.phone);
  if (!phone) throw new AppError("Sign in, or order as a guest with your mobile number.", 401);
  const [phoneHere, wifi] = await Promise.all([
    sharedLimit(`guest-order:${deviceKey}`, { limit: 6, windowMs: 600_000 }),
    sharedLimit(`guest-order-ip:${tenant.id}:${clientIp(req)}`, { limit: 80, windowMs: 600_000 }), // everyone on the café's Wi-Fi shares one address
  ]);
  if (!phoneHere.ok || !wifi.ok) throw new AppError("That's a lot of orders at once. Please wait a few minutes, or order at the counter.", 429);
  const person = await findOrCreatePhoneUser(tenant.id, phone, text(guest?.name, 60) || null);
  if (!person.guest || person.phoneVerified) throw new AppError("This number already has an account. Please sign in to order.", 409, { signIn: true });
  return person;
}
