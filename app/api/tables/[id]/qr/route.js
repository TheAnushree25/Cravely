import { api } from "@/modules/shared/http";
import { requireStaff, inScope } from "@/modules/access/guard";
import { prisma } from "@/lib/db";
import { tableUrl } from "@/modules/tables/codes";
import { headers } from "next/headers";

export const dynamic = "force-dynamic";

export const GET = api(async (_req, params) => {
  const gate = await requireStaff("floor.view");
  const { id } = params;
  const table = await prisma.table.findFirst({ where: { id, tenantId: gate.tenantId } });
  if (!table?.qrCode || !table.active || !inScope(gate, table.branchId)) return new Response("Not found", { status: 404 });
  const tenant = await prisma.tenant.findUnique({ where: { id: gate.tenantId } });
  const url = tableUrl({ host: (await headers()).get("host"), slug: tenant.slug, code: table.qrCode });
  try {
    const QR = await import("qrcode");
    const svg = await QR.toString(url, { type: "svg", margin: 4, errorCorrectionLevel: "M" });
    return new Response(svg, { headers: { "Content-Type": "image/svg+xml", "Cache-Control": "private, no-store" } });
  } catch {
    return new Response("QR generation failed.", { status: 503 });
  }
});
