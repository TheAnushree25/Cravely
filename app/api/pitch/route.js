import { prisma } from "@/lib/db";
import { recordAudit } from "@/lib/audit";
import { requirePlatform } from "@/modules/access/guard";
import { AppError } from "@/modules/shared/errors";
import { api } from "@/modules/shared/http";
import { withLock } from "@/modules/shared/live";

export const dynamic = "force-dynamic";

// The deck comes in two forms: the PDF that visitors of /pitch can download, and our own
// PowerPoint file. `begins` is how such a file really starts, whatever its name says.
const KINDS = {
  pdf: { name: "PDF", begins: "%PDF-", most: 15, mime: "application/pdf" },
  pptx: { name: "PowerPoint file", begins: "PK\x03\x04", most: 25, mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation" },
};
const MB = 1024 * 1024;

export const GET = api(async () => {
  await requirePlatform("settings");
  const latest = (kind) => prisma.pitchDeck.findFirst({ where: { kind }, orderBy: { version: "desc" }, select: { version: true, size: true, uploadedBy: true, createdAt: true } });
  const [pdf, pptx] = await Promise.all([latest("pdf"), latest("pptx")]);
  return { pdf, pptx };
});

// A form with `kind` (pdf or pptx) and `file`.
export const POST = api(async (req) => {
  const { person } = await requirePlatform("settings", true);
  // Refused before it is read, so a huge file never fills the memory.
  if (Number(req.headers.get("content-length")) > 26 * MB) throw new AppError("This file is too large. A PDF can have 15 MB, a PowerPoint file 25 MB.", 413);
  const form = await req.formData().catch(() => null);
  const file = form?.get("file"), kind = form?.get("kind");
  if (!file || typeof file === "string") throw new AppError("Choose a file first.");
  if (!Object.hasOwn(KINDS, kind ?? "")) throw new AppError("Choose a PDF or a PowerPoint file.");
  const { name, begins, most, mime } = KINDS[kind];
  if (file.size > most * MB) throw new AppError(`This file is too large. A ${name} can have ${most} MB.`, 413);
  const data = Buffer.from(await file.arrayBuffer());
  if (!data.subarray(0, begins.length).equals(Buffer.from(begins, "latin1"))) throw new AppError(`This is not a ${name}.`);

  return withLock("platform", "pitch", async (tx) => {
    const last = await tx.pitchDeck.findFirst({ where: { kind }, orderBy: { version: "desc" }, select: { version: true } });
    const version = (last?.version || 0) + 1;
    await tx.pitchDeck.create({ data: { kind, version, filename: `cravely-pitch-deck-${version}.${kind}`, mime, size: data.length, data, uploadedBy: person.name }, select: { id: true } });
    await recordAudit({ tx, person, action: "pitch.upload", target: `${name}, version ${version}`, meta: { size: data.length } });
    return { kind, version };
  });
});
