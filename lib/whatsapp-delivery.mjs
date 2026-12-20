import dns from "node:dns";
import https from "node:https";
import { BlockList, isIP } from "node:net";
import { decryptSecret } from "./crypto.js";

// Sends one WhatsApp message through the provider a café connected. Without a provider the
// café is in demo mode: messages are written down but never sent. This file also runs outside
// Next, so it only uses relative imports.

const SECRET = { meta: "token", twilio: "token", bsp: "apiKey" };

// The saved connection with its key readable. Rows from before keys were encrypted still work.
export function waConfig(tenant) {
  let c = {};
  try { c = JSON.parse(tenant?.waConfig || "{}") || {}; } catch { /* nothing usable saved */ }
  const name = SECRET[tenant?.waProvider];
  return name ? { ...c, [name]: decryptSecret(c[name]) } : c;
}

const complete = {
  meta: (c) => !!(c.phoneId && c.token),
  twilio: (c) => !!(c.sid && c.token && c.from),
  bsp: (c) => !!(c.url && c.apiKey),
};

export function waMode(tenant) {
  const p = tenant?.waProvider;
  return tenant?.waEnabled && Object.hasOwn(complete, p ?? "") && complete[p](waConfig(tenant)) ? p : "demo";
}

/* ------------------------------- Other providers ------------------------------- */

// Addresses that only exist inside a network. The "other provider" address is typed in by a
// café, and it must not make our server look around in its own network.
const INSIDE = new BlockList();
for (const [net, bits] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["224.0.0.0", 3]]) INSIDE.addSubnet(net, bits, "ipv4");
for (const [net, bits] of [["::", 127], ["64:ff9b::", 96], ["fc00::", 7], ["fe80::", 10], ["ff00::", 8]]) INSIDE.addSubnet(net, bits, "ipv6");
export const isInside = (ip) => INSIDE.check(ip, isIP(ip) === 6 ? "ipv6" : "ipv4");

const refused = () => new Error("bsp: the address is inside a private network");

// Checked at the moment of connecting, because a name can point somewhere else by then.
export const publicLookup = (host, options, done) => dns.lookup(host, { ...options, all: true }, (error, found) => {
  if (error) return done(error);
  if (!found.length || found.some((f) => isInside(f.address))) return done(refused());
  return options.all ? done(null, found) : done(null, found[0].address, found[0].family);
});

// Redirects are not followed: they could lead anywhere.
function postPublic(address, headers, payload) {
  const url = new URL(address), host = url.hostname.replace(/^\[|\]$/g, "");
  if (url.protocol !== "https:" || (isIP(host) && isInside(host))) throw refused();
  return new Promise((resolve, reject) => {
    const req = https.request(url, { method: "POST", headers: { ...headers, "Content-Length": Buffer.byteLength(payload) }, lookup: publicLookup, signal: AbortSignal.timeout(8000) }, (res) => {
      let text = "";
      res.setEncoding("utf8");
      res.on("data", (part) => { if (text.length < 2000) text += part; });
      res.on("end", () => resolve({ ok: res.statusCode >= 200 && res.statusCode < 300, status: res.statusCode, text }));
      res.on("error", reject);
    });
    req.on("error", reject);
    req.end(payload);
  });
}

async function post(url, headers, body) {
  const res = await fetch(url, { method: "POST", signal: AbortSignal.timeout(8000), headers, body });
  return { ok: res.ok, status: res.status, text: res.ok ? "" : await res.text() };
}

const JSON_TYPE = { "Content-Type": "application/json" };
const send = {
  meta: (c, to, body) => post(`https://graph.facebook.com/v19.0/${c.phoneId}/messages`, { ...JSON_TYPE, Authorization: `Bearer ${c.token}` },
    JSON.stringify({ messaging_product: "whatsapp", to, type: "text", text: { body } })),
  twilio: (c, to, body) => post(`https://api.twilio.com/2010-04-01/Accounts/${c.sid}/Messages.json`,
    { "Content-Type": "application/x-www-form-urlencoded", Authorization: `Basic ${Buffer.from(`${c.sid}:${c.token}`).toString("base64")}` },
    new URLSearchParams({ From: `whatsapp:${c.from}`, To: `whatsapp:${to}`, Body: body })),
  bsp: (c, to, body) => postPublic(c.url, { ...JSON_TYPE, Authorization: `Bearer ${c.apiKey}` }, JSON.stringify({ to, message: body, ...(c.extra || {}) })),
};

// Sends one message, or only writes it down in demo mode, and records how it went. A refusal
// by the provider is recorded, not thrown. With `messageId` the row exists already.
export async function deliverWhatsApp(prisma, { messageId, tenant, to, body, kind = "campaign", userId = null, toName = null, campaignId = null }) {
  const mode = waMode(tenant), result = { status: "demo", provider: mode === "demo" ? null : mode, error: null };
  if (mode !== "demo") {
    try {
      if (!to) throw new Error("No phone number");
      const answer = await send[mode](waConfig(tenant), to, body);
      if (!answer.ok) throw new Error(`${mode} ${answer.status}: ${answer.text.slice(0, 160)}`);
      result.status = "sent";
    } catch (e) {
      result.status = "failed";
      result.error = String(e?.message || e).slice(0, 300);
    }
  }
  if (messageId) return prisma.message.update({ where: { id: messageId }, data: result });
  return prisma.message.create({ data: { tenantId: tenant.id, campaignId, userId, kind, to: to || "", toName, body, ...result } });
}
