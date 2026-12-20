// Clears out rows that only mattered for a while.
const DAY = 86_400_000;

export async function tidy({ db, now }) {
  const before = (days) => new Date(now.getTime() - days * DAY);
  const counts = await Promise.all([
    db.rateWindow.deleteMany({ where: { resetMs: { lt: BigInt(now.getTime()) } } }),
    db.trackChallenge.deleteMany({ where: { expiresAt: { lt: before(1) } } }),
    db.mutationKey.deleteMany({ where: { expiresAt: { lt: now } } }),
    db.quote.deleteMany({ where: { expiresAt: { lt: before(2) } } }),
    db.tableBinding.deleteMany({ where: { expiresAt: { lt: before(30) } } }),
    db.orderGrant.deleteMany({ where: { expiresAt: { lt: before(30) } } }),
    db.cart.deleteMany({ where: { updatedAt: { lt: before(60) } } }),
    db.outboxEvent.deleteMany({ where: { completedAt: { lt: before(30) } } }),
    db.healthProbe.deleteMany({ where: { createdAt: { lt: before(30) } } }),
    db.jobRun.deleteMany({ where: { createdAt: { lt: before(30) } } }),
    db.importPreview.deleteMany({ where: { expiresAt: { lt: before(7) } } }),
  ]);
  const removed = counts.reduce((s, c) => s + c.count, 0);
  return removed ? `removed ${removed} old rows` : undefined;
}
