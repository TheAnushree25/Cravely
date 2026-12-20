import { AppError } from "@/modules/shared/errors";

// What a café offers right now. Each switch exists for the whole café and, where it makes
// sense, for one outlet; a service is on only when both are on. Every place that takes an
// order asks here, so a switch can't be worked around from an old page.
export function serviceSwitches(cafe, outlet = {}) {
  const on = (key) => cafe?.[key] !== false && outlet?.[key] !== false;
  const dineIn = on("dineInOn");
  return { dineIn, pickup: on("pickupOn"), qr: dineIn && cafe?.qrOn !== false };
}

// Throws when an order of this kind can't be taken here.
export function requireService(cafe, outlet, fulfilment) {
  const offers = serviceSwitches(cafe, outlet);
  if (fulfilment === "dinein" && !offers.dineIn) throw new AppError("This outlet isn't taking table orders right now. Please order at the counter.", 409, { code: "SERVICE_OFF" });
  if (fulfilment === "pickup" && !offers.pickup) throw new AppError("This outlet isn't taking pickup orders right now.", 409, { code: "SERVICE_OFF" });
  return offers;
}
