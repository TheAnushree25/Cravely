import { prisma } from "@/lib/db";
import { requirePlatform } from "@/modules/access/guard";
import { AppError } from "@/modules/shared/errors";
import { api } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

// The newest PowerPoint file, for the team only.
export const GET = api(async () => {
  await requirePlatform("settings");
  const deck = await prisma.pitchDeck.findFirst({ where: { kind: "pptx" }, orderBy: { version: "desc" }, select: { data: true, version: true } });
  if (!deck) throw new AppError("Nobody has uploaded a PowerPoint file yet.", 404);
  return new Response(deck.data, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      "Content-Disposition": `attachment; filename="Cravely pitch deck ${deck.version}.pptx"`, "Content-Length": String(deck.data.length),
      "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
    },
  });
});
