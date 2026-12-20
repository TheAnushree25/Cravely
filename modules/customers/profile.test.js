import { describe, expect, it } from "vitest";
import { profileChanges, publicProfile, tierOf } from "./profile";

describe("what a guest can change about themself", () => {
  it("is the name and the WhatsApp choice, whatever else is sent", () => {
    expect(profileChanges({ name: "  Asha   Rao ", waOptIn: false, email: "x@y.z", phone: "1", points: 9999, role: "owner", tenantId: "b" }))
      .toEqual({ name: "Asha Rao", waOptIn: false });
    expect(() => profileChanges({ points: 9999 })).toThrow(/nothing to save/i);
  });
  it("needs a real name and a clear choice", () => {
    expect(() => profileChanges({ name: "   " })).toThrow(/name/);
    expect(() => profileChanges({ name: "a".repeat(81) })).toThrow(/80/);
    expect(() => profileChanges({ waOptIn: "yes" })).toThrow(/yes or no/);
  });
});

describe("what a guest sees of their account", () => {
  it("has no secrets, and no address we made up for a mobile number", () => {
    const seen = publicProfile({ id: "u", name: null, email: "9812345678@phone.shoku", phone: "9812345678", password: "hash", otpHash: "x", points: 5, role: "customer", waOptIn: true, profileRev: 2 });
    expect(seen).toEqual({ id: "u", name: "", email: "", phone: "9812345678", points: 5, role: "customer", waOptIn: true, profileRev: 2 });
  });
  it("reads the levels from the café's own settings", () => {
    const cafe = { tiers: JSON.stringify([{ name: "Friend", min: 0 }, { name: "Regular", min: 100 }]) };
    expect(tierOf(40, cafe)).toMatchObject({ name: "Friend", next: { name: "Regular", toGo: 60 } });
    expect(tierOf(100, cafe)).toMatchObject({ name: "Regular", next: null });
  });
});
