import { beforeEach, describe, expect, it, vi } from "vitest";

const kept = vi.hoisted(() => { process.env.KEY_ENCRYPTION_KEY = "only-for-tests"; return { rows: [], log: [], cafe: null }; });
vi.mock("@/lib/db", () => ({ prisma: { platformSetting: { findMany: async () => kept.rows }, tenant: { findUnique: async () => kept.cafe } } }));
vi.mock("@/lib/rateLimit", () => ({ sharedLimit: async () => ({ ok: true }) }));
vi.mock("@/lib/audit", () => ({ recordAudit: async (entry) => { kept.log.push(entry); } }));
const { encryptSecret } = await import("@/lib/crypto");
const { isInside, platformAi, platformSettings, publicAddress, testAi } = await import("./settings");

const save = (values) => { kept.rows = Object.entries(values).map(([key, value]) => ({ key, value })); };
const me = { id: "u1", name: "Asha", email: "asha@cravely.test", role: "owner" };
const KEY = "sk-platform-0123456789";
const out = async () => [{ address: "104.18.6.192" }]; // what the name of a public server resolves to
beforeEach(() => { save({}); kept.log = []; kept.cafe = null; });

describe("what the rest of the app reads", () => {
  it("has sensible values before anybody saved anything", async () => {
    expect(await platformSettings()).toEqual({
      invoice: { issuer: "Cravely", address: "", gstin: "", prefix: "CRV", taxPct: 18, dueDays: 7, instructions: "" },
      newCafe: { planCode: "growth", trialDays: 14, gstRate: 5, loyaltyEarnRate: 10 },
      ai: { baseUrl: "https://api.openai.com/v1", model: "gpt-4o-mini", keySet: false }, support: { phone: "", email: "" },
    });
  });

  it("keeps a saved zero and an emptied field, and survives a broken number", async () => {
    save({ "newCafe.trialDays": "0", "invoice.address": "", "invoice.taxPct": "lots", "ai.key": encryptSecret(KEY) });
    const s = await platformSettings();
    expect([s.newCafe.trialDays, s.invoice.address, s.invoice.taxPct, s.ai.keySet]).toEqual([0, "", 18, true]);
    expect(JSON.stringify(s)).not.toContain(KEY);
  });

  it("offers the platform's AI account only when there is a key that can be read", async () => {
    expect(await platformAi()).toBeNull();
    save({ "ai.key": encryptSecret(KEY), "ai.model": "gpt-5" });
    expect(await platformAi()).toEqual({ key: KEY, base: "https://api.openai.com/v1", model: "gpt-5" });
    save({ "ai.key": "enc:v1:AAAA:BBBB:CCCC" });
    expect(await platformAi()).toBeNull();
  });
});

describe("the address of an AI provider", () => {
  it.each(["127.0.0.1", "10.1.2.3", "172.20.0.1", "192.168.1.1", "169.254.169.254", "100.100.0.1", "0.0.0.0", "::1", "::ffff:10.0.0.1", "fd00::1", "fe80::1"])(
    "knows %s is inside a network", (ip) => expect(isInside(ip)).toBe(true));
  it.each(["104.18.6.192", "172.32.0.1", "2606:4700::6812:6c0"])("knows %s is public", (ip) => expect(isInside(ip)).toBe(false));

  it.each([
    "http://api.openai.com/v1", "ftp://api.openai.com", "api.openai.com", "", "https://user:pass@api.openai.com/v1", "https://api.openai.com/v1?key=1",
    "https://127.0.0.1/v1", "https://[::1]/v1", "https://[::ffff:192.168.0.1]/v1", "https://2130706433/v1", "https://0x7f.1/v1",
  ])("refuses %s", (address) => expect(publicAddress(address, out)).rejects.toMatchObject({ status: 400 }));

  it("looks at where a name leads, not only at the name", async () => {
    expect(await publicAddress(" https://api.openai.com/v1/ ", out)).toBe("https://api.openai.com/v1");
    await expect(publicAddress("https://inside.example.com", async () => [{ address: "104.18.6.192" }, { address: "10.0.0.5" }])).rejects.toThrow(/private network/);
    await expect(publicAddress("https://nowhere.example.com", async () => { throw new Error("ENOTFOUND"); })).rejects.toThrow(/can't be found/);
  });
});

describe("trying an AI account", () => {
  it("uses what is saved for everything that wasn't typed", async () => {
    save({ "ai.key": encryptSecret(KEY), "ai.model": "gpt-5" });
    const ask = vi.fn(async () => ({ ok: true }));
    expect(await testAi(me, {}, { ask, look: out })).toMatchObject({ ok: true, model: "gpt-5" });
    expect(ask).toHaveBeenCalledWith({ key: KEY, base: "https://api.openai.com/v1", model: "gpt-5" });
    expect(kept.log[0]).toMatchObject({ action: "ai.test", meta: { worked: true, model: "gpt-5" } });
  });

  it("never sends a saved key to another address", async () => {
    save({ "ai.key": encryptSecret(KEY) });
    const ask = vi.fn();
    await expect(testAi(me, { baseUrl: "https://evil.example.com/v1" }, { ask, look: out })).rejects.toThrow(/enter its key as well/);
    kept.cafe = { id: "c1", slug: "blue", aiApiKey: encryptSecret("sk-cafe-0123456789"), aiBaseUrl: "https://api.groq.com/openai/v1", aiModel: "llama" };
    await expect(testAi(me, { tenantId: "c1", baseUrl: "https://evil.example.com/v1" }, { ask, look: out })).rejects.toThrow(/enter its key as well/);
    expect(ask).not.toHaveBeenCalled();
  });

  it("takes the key out of what the provider answers, and out of the log", async () => {
    const typed = "sk-typed-0123456789";
    const ask = async ({ key }) => ({ ok: false, error: `Incorrect API key provided: ${key}` });
    const answer = await testAi(me, { apiKey: typed, baseUrl: "https://api.example.com/v1", model: "m" }, { ask, look: out });
    expect(answer).toMatchObject({ ok: false, error: "Incorrect API key provided: …" });
    expect(JSON.stringify([answer, kept.log])).not.toContain(typed);
  });

  it("gives up after a while", async () => {
    vi.useFakeTimers();
    const waiting = testAi(me, { apiKey: "sk-typed-0123456789" }, { ask: () => new Promise(() => {}), look: out });
    await vi.advanceTimersByTimeAsync(15_000);
    vi.useRealTimers();
    expect(await waiting).toMatchObject({ ok: false, error: expect.stringMatching(/15 seconds/) });
  });
});
