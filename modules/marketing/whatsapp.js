import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { encryptionEnabled, encryptSecret } from "@/lib/crypto";
import { prisma } from "@/lib/db";
import { normalizePhone } from "@/lib/otp";
import { sharedLimit } from "@/lib/rateLimit";
import { deliverWhatsApp, isInside, waConfig, waMode } from "@/lib/whatsapp-delivery.mjs";
import { logActivity } from "@/modules/activity/service";
import { maskPhone } from "@/modules/customers/tiers";
import { AppError, text, wholeNumber } from "@/modules/shared/errors";
import { parseMap } from "@/modules/shared/json";
import { cafeName } from "./audience";
import { plainReason } from "./rules";

const fits = (shape, message) => (value) => {
  const typed = text(value, 300);
  if (!shape.test(typed)) throw new AppError(message);
  return typed;
};

// The address of another provider: https, public, and without anything secret in it. The
// sender checks again when it connects, because a name can point somewhere else by then.
async function publicAddress(value, look) {
  let url;
  try { url = new URL(text(value, 300)); } catch { throw new AppError("Enter your provider's full address. It starts with https://"); }
  if (url.protocol !== "https:") throw new AppError("The address has to start with https://");
  if (url.username || url.password) throw new AppError("Leave the name and password out of the address. The key has its own field.");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const found = isIP(host) ? [{ address: host }] : await look(host, { all: true }).catch(() => []);
  if (!found.length) throw new AppError("That address can't be found. Check the spelling.");
  if (found.some((f) => isInside(f.address))) throw new AppError("That address is inside a private network. Use your provider's public one.");
  return url.href;
}

// What each way to connect needs: fields anybody may read again, and one key nobody may.
const PROVIDERS = {
  meta: { secret: "token", fields: { phoneId: fits(/^\d{5,25}$/, "The phone number ID has only digits. Copy it from your Meta account.") } },
  twilio: {
    secret: "token",
    fields: {
      sid: fits(/^AC[0-9a-f]{32}$/i, "The account SID starts with AC and has 34 characters."),
      from: fits(/^\+[1-9]\d{7,14}$/, "Enter the sending number with its country code, like +919800000000."),
    },
  },
  bsp: { secret: "apiKey", fields: { url: publicAddress } },
};

const cafeOf = (gate) => prisma.tenant.findUnique({ where: { id: gate.tenantId } });

// The test goes to the owner's own number, or to the café's when the owner has none.
async function ownNumber(gate, cafe) {
  const me = await prisma.user.findUnique({ where: { id: gate.staff.id }, select: { phone: true } });
  return normalizePhone(me?.phone) || normalizePhone(cafe.contactPhone);
}

// The key itself never leaves the server, only that there is one and how it ends.
export async function whatsappSettings(gate) {
  const cafe = await cafeOf(gate), saved = parseMap(cafe.waConfig);
  const provider = Object.hasOwn(PROVIDERS, cafe.waProvider ?? "") ? cafe.waProvider : "", way = PROVIDERS[provider];
  const key = way ? waConfig(cafe)[way.secret] : "";
  return {
    rev: cafe.settingsRev, provider, live: cafe.waEnabled, demo: waMode(cafe) === "demo", orderUpdates: cafe.waTriggers, reminders: cafe.waNudges,
    fields: Object.fromEntries(Object.keys(way?.fields || {}).map((f) => [f, String(saved[f] ?? "")])),
    key: { set: !!(way && saved[way.secret]), last4: key ? String(key).slice(-4) : "" },
    testTo: maskPhone(await ownNumber(gate, cafe)),
  };
}

const sameServer = (a, b) => { try { return new URL(a).origin === new URL(b).origin; } catch { return false; } };

export async function saveWhatsapp(gate, body, { look = lookup } = {}) {
  const provider = text(body.provider, 20), cafe = await cafeOf(gate), old = parseMap(cafe.waConfig);
  if (provider && !Object.hasOwn(PROVIDERS, provider)) throw new AppError("Choose how to connect.");
  const way = PROVIDERS[provider], next = {}, same = provider === (cafe.waProvider || "");
  let typed = "";
  if (way) {
    for (const [name, clean] of Object.entries(way.fields)) next[name] = await clean(body.fields?.[name], look);
    typed = typeof body.key === "string" ? body.key.trim() : "";
    if (typed && !/^[\x21-\x7e]{8,600}$/.test(typed)) throw new AppError("That doesn't look like a key. Copy it again, without spaces.");
    if (typed && process.env.NODE_ENV === "production" && !encryptionEnabled()) throw new AppError("This server can't keep a key safely yet. Ask Cravely to set that up first.", 409);
    const kept = same && !typed ? old[way.secret] : "";
    if (kept && provider === "bsp" && !sameServer(old.url, next.url)) throw new AppError("This is another provider's address, so enter its key as well.");
    // A key from before encryption stays as it is on a server that can't encrypt, so sending can still be switched off.
    if (typed || kept) next[way.secret] = typed || encryptionEnabled() ? encryptSecret(typed || kept) : kept;
    if (same && old.extra) next.extra = old.extra;
  }
  const data = { waProvider: provider || null, waConfig: JSON.stringify(next), waEnabled: body.live === true, waTriggers: body.orderUpdates === true, waNudges: body.reminders === true };
  if (data.waEnabled && !way) throw new AppError("Choose how to connect before you switch sending on.");
  if (data.waEnabled && waMode(data) === "demo") throw new AppError(next[way.secret] ? "The saved key can't be read any more. Enter it again." : "Enter the key before you switch sending on.");
  const moved = (f) => String(old[f] ?? "") !== String(next[f] ?? "");
  const changed = [
    (!same || (way && Object.keys(way.fields).some(moved))) && "connection", typed && "key", data.waEnabled !== cafe.waEnabled && (data.waEnabled ? "sending on" : "sending off"),
    data.waTriggers !== cafe.waTriggers && "order updates", data.waNudges !== cafe.waNudges && "reminders",
  ].filter(Boolean);
  await prisma.$transaction(async (tx) => {
    const won = await tx.tenant.updateMany({ where: { id: cafe.id, settingsRev: wholeNumber(body.rev, { fallback: -1 }) }, data: { ...data, settingsRev: { increment: 1 } } });
    if (!won.count) throw new AppError("The settings were just changed somewhere else. Open them again to see the latest.", 409);
    if (changed.length) await logActivity({ gate, tx, action: "whatsapp.update", target: "WhatsApp", meta: { changed } });
  });
  return whatsappSettings(gate);
}

export async function sendTest(gate) {
  const cafe = await cafeOf(gate), to = await ownNumber(gate, cafe);
  if (waMode(cafe) === "demo") throw new AppError("Connect WhatsApp and switch sending on first.", 409);
  if (!to) throw new AppError("Add your café's phone number in Settings first. The test goes there.", 409);
  if (!(await sharedLimit(`wa-test:${cafe.id}`, { limit: 5, windowMs: 3_600_000 })).ok) throw new AppError("Five tests an hour is the limit. Try again later.", 429);
  const sent = await deliverWhatsApp(prisma, { tenant: cafe, to, kind: "test", userId: gate.staff.id, toName: gate.staff.name, body: `This is a test from ${cafeName(cafe)}. WhatsApp is working.` });
  await logActivity({ gate, action: "whatsapp.test", target: maskPhone(to), meta: { state: sent.status === "sent" ? "Sent" : "Not sent" } });
  if (sent.status !== "sent") throw new AppError(`${plainReason(sent.error)}. Check the settings and try again.`, 502);
  return { to: maskPhone(to) };
}
