import { NextResponse } from "next/server";
import { AppError } from "./errors";

// Wraps a route handler so every API answers the same way: the returned value as
// JSON, an AppError as its own status and message, and anything unexpected as a
// logged 500 that tells the caller nothing about the inside.
export function api(handler) {
  return async (req, ctx) => {
    try {
      const params = ctx?.params ? await ctx.params : {};
      const result = await handler(req, params);
      return result instanceof Response ? result : NextResponse.json(result === undefined ? { ok: true } : result);
    } catch (e) {
      if (e instanceof AppError) {
        return NextResponse.json({ error: e.message, ...(e.extra || {}) }, { status: e.status });
      }
      console.error(`[api] ${req.method} ${new URL(req.url).pathname}`, e);
      return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
    }
  };
}

export async function readJson(req) {
  try {
    const body = await req.json();
    if (body && typeof body === "object") return body;
  } catch { /* falls through */ }
  throw new AppError("Invalid request", 400);
}

export const query = (req) => new URL(req.url).searchParams;
