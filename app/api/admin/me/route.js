import { prisma } from "@/lib/db";
import { getHostTenant } from "@/lib/tenant";
import { requireStaff } from "@/modules/access/guard";
import { capsFor, ROLE_LABEL } from "@/modules/access/rules";
import { api } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

// Who is signed in, what they may do and the outlets they work at. The console's menu and
// buttons are built from this; the server checks every action again by itself.
export const GET = api(async () => {
  const gate = await requireStaff(null);
  const cafe = await getHostTenant();
  const branches = await prisma.branch.findMany({
    where: { tenantId: gate.tenantId, archived: false, ...(gate.branchIds === null ? {} : { id: { in: gate.branchIds } }) },
    select: { id: true, name: true, status: true, pausedUntil: true }, orderBy: [{ sort: "asc" }, { createdAt: "asc" }],
  });
  return {
    id: gate.staff.id, name: gate.staff.name, email: gate.staff.email, role: gate.staff.role, roleLabel: ROLE_LABEL[gate.staff.role],
    caps: capsFor(gate.staff.role), everywhere: gate.branchIds === null, branches,
    cafe: { name: cafe.name, slug: cafe.slug, pos: cafe.posEnabled, suspended: cafe.status === "suspended" },
  };
});
