import { prisma } from "@/lib/db";
import { clientIp, sharedLimit } from "@/lib/rateLimit";
import { AppError } from "@/modules/shared/errors";
import { api } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

// The newest PDF, for anybody who has the link to the pitch page.
export const GET = api(async (req) => {
  if (!(await sharedLimit(`pitch:${clientIp(req)}`, { limit: 20, windowMs: 600_000 })).ok) throw new AppError("That's a lot of downloads. Try again in ten minutes.", 429);
  const deck = await prisma.pitchDeck.findFirst({ where: { kind: "pdf" }, orderBy: { version: "desc" }, select: { data: true } });
  if (!deck) throw new AppError("There is no PDF of the deck yet.", 404);
  return new Response(deck.data, {
    headers: {
      "Content-Type": "application/pdf", "Content-Disposition": 'attachment; filename="Cravely pitch deck.pdf"', "Content-Length": String(deck.data.length),
      "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff",
    },
  });
});
