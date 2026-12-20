import { withLock } from "@/modules/shared/live";

// Changes to one café's menu wait for each other, and every outlet's screens hear about them.
// The outlets come first: a sale also takes its outlet before the stock, and two changes that
// lock in the same order can't block each other.
export const changeMenu = (tenantId, work) => withLock("menu", tenantId, async (tx) => {
  await tx.branch.updateMany({ where: { tenantId, archived: false }, data: { rev: { increment: 1 } } });
  return work(tx);
});
