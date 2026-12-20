import { AppError } from "@/modules/shared/errors";

export function audienceFilter(audience) {
  if (audience === "all") return {};
  const match = typeof audience === "string" && /^(plan|status):([^:]{1,80})$/.exec(audience);
  if (!match || !match[2].trim()) throw new AppError("Choose a valid audience.");
  return { [match[1]]: match[2].trim() };
}
