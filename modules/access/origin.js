import { AppError } from "@/modules/shared/errors";

export function assertSameOrigin(req) {
  const origin = req.headers.get("origin");
  const host = (req.headers.get("host") || "").trim().toLowerCase();
  if (!origin) {
    const fetchSite = req.headers.get("sec-fetch-site");
    if (fetchSite && fetchSite !== "same-origin" && fetchSite !== "none") {
      throw new AppError("This request was blocked.", 403);
    }
    return;
  }
  let parsed;
  try { parsed = new URL(origin); } catch { throw new AppError("This request was blocked.", 403); }
  const site = req.headers.get("sec-fetch-site");
  if (!["https:", "http:"].includes(parsed.protocol) || parsed.host !== host ||
      (site && site !== "same-origin" && site !== "none")) {
    throw new AppError("This request was blocked.", 403);
  }
}
