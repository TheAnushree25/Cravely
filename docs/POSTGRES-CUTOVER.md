# Postgres cutover and migrations

The runtime schema is PostgreSQL. Application boot no longer pushes schema or accepts data loss.

## Fresh database

```bash
npx prisma migrate deploy
node prisma/seed.js
```

## Existing database

1. Take a backup.
2. Compare the live catalog with `prisma/migrations/0000_baseline`.
3. Mark the baseline applied only when the catalog matches.
4. Apply later migrations with `npx prisma migrate deploy`.
5. Run `node scripts/backfill-branches.mjs --dry-run`, then without `--dry-run`.
6. Run `node scripts/backfill-table-codes.mjs`.

## Rollback

Keep additive columns. Restore the previous app release only if it can read the new schema. Do not restore an old dump over newer sales.
