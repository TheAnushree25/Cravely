import { requireStaff } from "@/modules/access/guard";
import { api } from "@/modules/shared/http";
import { rotateTable } from "@/modules/tables/service";

export const dynamic = "force-dynamic";

export const POST = api(async (_req, { id }) => rotateTable(await requireStaff("floor.layout"), id));
