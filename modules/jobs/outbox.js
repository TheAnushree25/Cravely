export async function enqueue(tx, { tenantId = null, cause, type, payload = {} }) {
  return tx.outboxEvent.upsert({
    where: { cause },
    update: {},
    create: { tenantId, cause, type, payload: JSON.stringify(payload) },
  });
}
