import { prisma } from "@/lib/db";

// Runs `work` while holding a lock on one thing (a branch, usually). Two people
// booking the last table wait for each other instead of both getting it. The lock is
// Postgres's own, so it also holds between several copies of the app, and it is
// released by itself when the transaction ends.
export function withLock(scope, id, work) {
  return prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`${scope}:${id}`}, 0))`;
      return work(tx);
    },
    { maxWait: 8000, timeout: 15000 }
  );
}

// Screens poll "has anything changed since revision N?", which costs one primary-key
// read. Every live change to a branch therefore has to move its revision on.
export const bumpRev = (tx, branchId) =>
  branchId ? tx.branch.update({ where: { id: branchId }, data: { rev: { increment: 1 } }, select: { rev: true } }) : null;
