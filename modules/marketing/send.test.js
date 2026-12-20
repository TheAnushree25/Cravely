import { describe, expect, it, vi } from "vitest";
import { isInside, publicLookup, waMode } from "@/lib/whatsapp-delivery.mjs";
import { cleanTemplate, groupsOf, personalize, plainReason } from "./rules";
import { sendQueued } from "./send";

const asha = { name: "Asha Rao", points: 120, toReward: 30, tier: "Silver" };

describe("the text", () => {
  it("fills in what we know about a guest", () => {
    expect(personalize("Hi {name}, {points} points at {brand}, {toReward} to go", asha, "Alpha")).toBe("Hi Asha, 120 points at Alpha, 30 to go");
    expect(personalize("Hi {name}", { ...asha, name: "अनुश्री सिंह" }, "Alpha")).toBe("Hi अनुश्री");
    expect(personalize("Hi {name}", { ...asha, name: "" }, "Alpha")).toBe("Hi there");
  });
  it("never lets a guest's name bring its own placeholder", () => {
    expect(personalize("Hi {name}", { ...asha, name: "{points}" }, "Alpha")).not.toContain("120");
  });
  it("refuses a placeholder nobody can fill in", () => {
    expect(() => cleanTemplate("Hi {nmae}")).toThrow(/nmae/);
    expect(() => cleanTemplate("   ")).toThrow();
    expect(() => cleanTemplate("a".repeat(1001))).toThrow();
    expect(cleanTemplate(" Hi {name} ")).toBe("Hi {name}");
  });
});

describe("the groups", () => {
  const inside = (person) => groupsOf([{ name: "Member", min: 0 }, { name: "Gold", min: 500 }]).filter((g) => g.has(person)).map((g) => g.id);
  it("puts people where they belong", () => {
    expect(inside({ orders: 6, toReward: 0, daysAway: 2, daysHere: 90, tier: "Gold" })).toEqual(["all", "loyal", "tier:Gold"]);
    expect(inside({ orders: 1, toReward: 40, daysAway: 40, daysHere: 5, tier: "Member" })).toEqual(expect.arrayContaining(["all", "near_reward", "lapsed"]));
  });
  it("makes nothing up about people without orders or a café without rewards", () => {
    const groups = inside({ orders: 0, toReward: null, daysAway: null, daysHere: 90, tier: "Member" });
    for (const id of ["loyal", "near_reward", "lapsed"]) expect(groups).not.toContain(id);
  });
});

describe("the connection", () => {
  const cafe = (waProvider, config, waEnabled = true) => ({ waProvider, waEnabled, waConfig: JSON.stringify(config) });
  it("is a demo until everything is there and sending is on", () => {
    const meta = { phoneId: "12345", token: "saved-before-encryption" };
    expect(waMode(cafe("meta", meta))).toBe("meta");
    expect([waMode(cafe("meta", meta, false)), waMode(cafe("meta", { phoneId: "1" })), waMode(cafe("constructor", {}))]).toEqual(["demo", "demo", "demo"]);
    expect(waMode(cafe("meta", { phoneId: "12345", token: "enc:v1:x:y:z" }))).toBe("demo"); // a key we can't read
  });
  it("never reaches into a private network", async () => {
    for (const ip of ["127.0.0.1", "10.1.2.3", "192.168.0.10", "169.254.169.254", "172.20.0.1", "::1", "fd00::1", "::ffff:10.0.0.1"]) expect([ip, isInside(ip)]).toEqual([ip, true]);
    expect([isInside("1.1.1.1"), isInside("2606:4700::1111")]).toEqual([false, false]);
    expect(await new Promise((done) => publicLookup("localhost", {}, done))).toBeInstanceOf(Error);
  });
  it("explains a refusal without the provider's own words", () => {
    for (const raw of ["meta 401: {\"error\":\"secret detail\"}", "twilio 400: secret detail"]) expect(plainReason(raw)).not.toContain("secret detail");
  });
});

describe("sending", () => {
  const cafe = { id: "t", status: "active", waNudges: true, waEnabled: false };
  const message = (id, over) => ({ id, tenantId: "t", userId: id, kind: "campaign", to: "+91", body: "Hi", provider: null, ...over });
  // Hands out the claimed groups one after the other, the way the database does.
  function fake(groups, guests) {
    const update = vi.fn(async ({ data }) => data);
    return { update, message: { update, updateMany: vi.fn() }, $executeRaw: vi.fn(), $queryRaw: vi.fn(async () => groups.shift() || []), tenant: { findMany: async () => [cafe] }, user: { findMany: async () => guests } };
  }
  it("leaves out people whose mind or number changed since", async () => {
    const db = fake([[message("a"), message("b"), message("c"), message("gone")]], [{ id: "a", phone: "+91", waOptIn: true }, { id: "b", phone: "+91", waOptIn: false }, { id: "c", phone: "+92", waOptIn: true }]);
    await sendQueued({ db });
    expect(db.update.mock.calls.filter(([c]) => c.data.status === "skipped")).toHaveLength(3);
  });
  it("stops after sixty, and says nothing when there was nothing to do", async () => {
    const ten = () => Array.from({ length: 10 }, (_, i) => message(`g${i}`)), guests = ten().map((m) => ({ id: m.id, phone: "+91", waOptIn: true }));
    expect(await sendQueued({ db: fake(Array.from({ length: 9 }, ten), guests) })).toMatch(/^60 /);
    expect(await sendQueued({ db: fake([], []) })).toBeUndefined();
  });
});
