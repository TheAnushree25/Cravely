import { requireStaff } from "@/modules/access/guard";
import { changeOffer, removeOffer } from "@/modules/marketing/offers";
import { api, readJson } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

export const PATCH = api(async (req, { id }) => changeOffer(await requireStaff("marketing"), id, await readJson(req)));

export const DELETE = api(async (req, { id }) => removeOffer(await requireStaff("marketing"), id));
