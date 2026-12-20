# Cravely

One system for a café: guests order from a QR code at the table, the kitchen works from a screen, the counter bills with GST, and the owner sees the whole day. One installation serves many cafés, each under its own name and address.

Next.js 15 (JavaScript), React 18, Tailwind, Prisma on PostgreSQL 16, NextAuth, Razorpay.

## Run it on your computer

```bash
npm install
cp .env.example .env      # fill in DATABASE_URL and NEXTAUTH_SECRET
npm run db:migrate        # creates the tables
node scripts/seed-plans.mjs
node scripts/seed-qa.mjs  # optional: "Marigold Café", a full demo café (--remove takes it away)
npm run dev
npm run jobs              # second window: messages, unpaid orders, sold-out timers, invoices
```

Open http://localhost:3000. `/admin` is the café's console and `/super` is the platform's.

## Where things are

| Folder | What it holds |
|---|---|
| `app/` | Pages and API routes. Thin: they check who is asking and call a module |
| `modules/` | The rules of the business: orders, payments, till, menu, points, offers, plans |
| `lib/` | Links to the outside: database, Razorpay, WhatsApp, SMS, AI, encryption |
| `components/` | The screens' parts. They never touch the database (`npm run check:boundaries`) |
| `prisma/` | Tables and migrations |
| `tests/` | Integration tests against a real PostgreSQL |
| `reel/` | The promo reel and the engine that makes it. `reel/REEL-ENGINE-PROMPT.md` is the complete prompt for making more. Not part of the app |

## Checks

`npm run lint`, `npm run check:boundaries`, `npm test` and `npm run test:integration` (needs `TEST_DATABASE_URL`, a database of its own).

## Put it online

Either `docker compose up -d` (database, app and jobs) or `scripts/deploy.sh` on a server with nginx and pm2.

1. Fill in `.env`, then run `npm run check:env`. It names everything that is missing.
2. `npm run db:migrate`, then `node scripts/seed-plans.mjs`.
3. Keep the jobs running. Without them messages aren't sent and unpaid orders aren't closed.
4. Run `scripts/backup-db.sh` every night from cron, and restore one copy as a test.
5. Set the Razorpay webhook and make one real payment and one refund.
6. Add a café with `scripts/add-cafe.sh <slug>`, unless the server already answers for every subdomain.
