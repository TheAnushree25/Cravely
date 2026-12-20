import { prisma } from "@/lib/db";
import { clientIp, sharedLimit } from "@/lib/rateLimit";
import { getCurrentTenant } from "@/lib/tenant";
import { cleanEmail, passwordProblem, PASSWORD_PROBLEMS } from "@/modules/access/password";
import { hashSecret } from "@/modules/access/secrets";
import { AppError, text } from "@/modules/shared/errors";
import { api, readJson } from "@/modules/shared/http";

export const dynamic = "force-dynamic";

const TAKEN = "An account with this email already exists. Please sign in.";

export const POST = api(async (req) => {
  const tenant = await getCurrentTenant();
  if (!tenant) throw new AppError("This café is unavailable right now.", 403);
  const body = await readJson(req);
  const email = cleanEmail(body.email);
  if (!email) throw new AppError("Enter a valid email address.");
  const problem = passwordProblem(body.password, { email });
  if (problem) throw new AppError(PASSWORD_PROBLEMS[problem]);
  if (!(await sharedLimit(`register:${clientIp(req)}`, { limit: 20, windowMs: 600_000 })).ok) throw new AppError("Too many tries. Please wait a few minutes.", 429);

  if (await prisma.user.findFirst({ where: { email, tenantId: tenant.id }, select: { id: true } })) throw new AppError(TAKEN, 409);
  try {
    await prisma.user.create({ data: { tenantId: tenant.id, email, name: text(body.name, 80) || null, password: await hashSecret(body.password), role: "customer" } });
  } catch (e) {
    if (e?.code === "P2002") throw new AppError(TAKEN, 409); // the same form sent twice
    throw e;
  }
  return { ok: true };
});
