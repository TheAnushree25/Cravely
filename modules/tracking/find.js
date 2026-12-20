import { prisma } from "@/lib/db";

// The newest order of the last seven days placed with a phone number, or the one whose
// number was typed in.
export function recentOrderFor({ tenantId, phone, orderNo }) {
  return prisma.order.findFirst({
    where: {
      tenantId, user: { phone }, createdAt: { gte: new Date(Date.now() - 7 * 86_400_000) },
      ...(orderNo ? { orderNo: { equals: orderNo, mode: "insensitive" } } : {}),
    },
    orderBy: { createdAt: "desc" },
    select: { id: true },
  });
}
