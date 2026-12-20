import { prisma } from "@/lib/db";
import { AppError, text } from "@/modules/shared/errors";

export const COMMENT_MAX = 250;

export function cleanFeedback(body) {
  if (!Number.isInteger(body.rating) || body.rating < 1 || body.rating > 5) throw new AppError("Choose a rating from 1 to 5.");
  const comment = text(body.comment, 5000);
  if (comment.length > COMMENT_MAX) throw new AppError(`Keep your comment under ${COMMENT_MAX} characters.`);
  return { rating: body.rating, comment: comment || null };
}

const view = (f) => ({ rating: f.rating, comment: f.comment || "", reply: f.reply || "", sentAt: f.createdAt });

export async function feedbackFor({ tenantId, orderId }) {
  const found = await prisma.feedback.findFirst({ where: { tenantId, orderId } });
  return found && view(found);
}

// About one order: who and where come from the order itself, never from the form. An order
// has one answer; sending a second one shows the first.
export async function rateOrder({ order, body }) {
  const said = cleanFeedback(body);
  const guest = await prisma.user.findUnique({ where: { id: order.userId }, select: { name: true } });
  try {
    const made = await prisma.feedback.create({
      data: { ...said, tenantId: order.tenantId, orderId: order.id, userId: order.userId, name: guest?.name || null, branchId: order.branchId },
    });
    return { feedback: view(made), repeat: false };
  } catch (e) {
    if (e.code !== "P2002") throw e;
    return { feedback: await feedbackFor({ tenantId: order.tenantId, orderId: order.id }), repeat: true };
  }
}

// About the visit in general, signed in or not.
export async function rateVisit({ tenantId, branchId, diner, body }) {
  const made = await prisma.feedback.create({ data: { ...cleanFeedback(body), tenantId, branchId, userId: diner?.id || null, name: diner?.name || null } });
  return { feedback: view(made), repeat: false };
}
