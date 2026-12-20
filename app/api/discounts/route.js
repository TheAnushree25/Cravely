import { requireStaff } from "@/modules/access/guard";
import { addOffer, listOffers } from "@/modules/marketing/offers";
import { api, readJson } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

export const GET = api(async () => listOffers(await requireStaff("marketing")));

export const POST = api(async (req) => addOffer(await requireStaff("marketing"), await readJson(req)));
