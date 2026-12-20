import crypto from "node:crypto";
import { withLock } from "./live";
import { AppError } from "./errors";

export function fingerprint(payload) {
  return crypto.createHash("sha256").update(JSON.stringify(payload ?? null)).digest("hex");
}

export async function withIdempotency({ tenantId, scope, actorKey, operation, key, payload, ttlMs = 86_400_000 }, work) {
  if (!key) throw new AppError("A retry key is required.", 400);
  const fp = fingerprint(payload);
  const identity = { scope, actorKey, operation, key };
  return withLock("mutation", fingerprint(identity), async (tx) => {
    const existing = await tx.mutationKey.findUnique({ where: { scope_actorKey_operation_key: identity } });
    if (existing) {
      if (existing.tenantId !== tenantId || existing.fingerprint !== fp || !existing.outcome) {
        throw new AppError("This retry does not match the original request.", 409);
      }
      return JSON.parse(existing.outcome);
    }
    const result = await work(tx);
    await tx.mutationKey.create({
      data: {
        tenantId, ...identity, fingerprint: fp,
        outcome: JSON.stringify(result), expiresAt: new Date(Date.now() + ttlMs),
      },
    });
    return result;
  });
}
