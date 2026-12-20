import { isPaymentsConfigured } from "@/lib/payments";
import { assertSameOrigin } from "@/modules/access/origin";
import { branchState } from "@/modules/branches/rules";
import { openBag } from "@/modules/orders/checkout";
import { quoteCart } from "@/modules/orders/quote";
import { AppError } from "@/modules/shared/errors";
import { api, readJson } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

// The bag with today's prices, held for ten minutes.
export const POST = api(async (req) => {
  assertSameOrigin(req);
  const body = await readJson(req);
  const { tenant, branch, diner, cart, binding } = await openBag(body.bag);
  if (!branchState(branch).accepting) throw new AppError("This outlet is not taking orders right now.", 409);
  if (cart.lines.length && body.tableId !== undefined && body.tableId !== (binding?.tableId || null)) throw new AppError("Your table changed. Please review your bag.", 409);
  const quote = await quoteCart({ tenant, userId: diner?.id, cart, binding, fulfilment: body.fulfilment, promo: body.promo, rewardId: body.rewardId, payment: body.payment });
  return { ...quote, onlineAvailable: isPaymentsConfigured() };
});
