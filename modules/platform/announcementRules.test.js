import { describe, expect, it } from "vitest";
import { audienceText, BODY_MAX, parseAudience, readAnnouncement, readAudience, readWhen, stateOf } from "./announcementRules";

const refused = { status: 400 };
const attempt = (work) => { try { return work(); } catch (e) { return { status: e.status }; } };

describe("when an announcement goes out", () => {
  it("reads the day and time as India time", () => {
    expect(readWhen({ when: "now", date: "2026-12-24", time: "09:00" })).toBeNull();
    expect(readWhen({ when: "later", date: "2026-12-24", time: "09:00" })).toEqual(new Date("2026-12-24T03:30:00Z"));
    expect(readWhen({ when: "later", date: "2026-12-24", time: "00:15" })).toEqual(new Date("2026-12-23T18:45:00Z"));
  });
  it("never takes a half-filled form for \"now\"", () => {
    for (const form of [{}, { when: "later" }, { when: "later", date: "2026-12-24" }, { when: "later", date: "2026-02-30", time: "09:00" }, { when: "later", date: "2026-12-24", time: "25:00" }, { when: "soon" }]) {
      expect(attempt(() => readWhen(form))).toEqual(refused);
    }
  });
});

describe("who gets it", () => {
  it("takes known groups, and the chosen cafés once each", () => {
    expect(readAudience({ who: "plan:growth", people: "owners", cafes: "x" })).toEqual({ who: "plan:growth", people: "owners" });
    expect(readAudience({ who: "cafes", people: "team", cafes: "b,a,b" })).toEqual({ who: "cafes", people: "team", cafes: ["a", "b"] });
    for (const form of [{ who: "everyone", people: "team" }, { who: "all" }, { who: "all", people: "toString" }, { who: "cafes", people: "team" }, { who: "constructor", people: "team" }]) {
      expect(attempt(() => readAudience(form))).toEqual(refused);
    }
  });
  it("still reads how the first ones were kept", () => {
    expect(audienceText(parseAudience("all"))).toBe("All cafés, the whole team");
    expect(audienceText(parseAudience("plan:growth"), { growth: "Growth" })).toBe("Growth plan, the whole team");
    expect(audienceText(parseAudience(JSON.stringify({ who: "past_due", people: "owners" })))).toBe("Payment late, owners only");
  });
});

describe("the message", () => {
  const form = { who: "all", people: "team", when: "now", title: " New ", body: "Text" };
  it("needs a title and a text that fit the banner", () => {
    expect(readAnnouncement(form)).toEqual({ title: "New", body: "Text", audience: '{"who":"all","people":"team"}', scheduledAt: null });
    for (const extra of [{ title: " " }, { body: "" }, { title: "x".repeat(61) }, { body: "x".repeat(BODY_MAX + 1) }]) expect(attempt(() => readAnnouncement({ ...form, ...extra }))).toEqual(refused);
  });
  it("is cancelled before it goes out, taken down afterwards", () => {
    const cancelledAt = new Date();
    expect([{ sent: false }, { sent: true }, { sent: false, cancelledAt }, { sent: true, cancelledAt }].map(stateOf)).toEqual(["scheduled", "sent", "cancelled", "stopped"]);
  });
});
