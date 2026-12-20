import { describe, expect, it } from "vitest";
import { requireService, serviceSwitches } from "./switches";

describe("what an outlet offers", () => {
  it("is on only when the café and the outlet both have it on", () => {
    expect(serviceSwitches({ dineInOn: true, pickupOn: true, qrOn: true }, { dineInOn: true, pickupOn: false })).toEqual({ dineIn: true, pickup: false, qr: true });
    expect(serviceSwitches({ dineInOn: false, pickupOn: true, qrOn: true }, {})).toEqual({ dineIn: false, pickup: true, qr: false });
    expect(serviceSwitches({ qrOn: false }, {})).toEqual({ dineIn: true, pickup: true, qr: false });
  });
  it("treats cafés from before the switches as having everything on", () => {
    expect(serviceSwitches({}, undefined)).toEqual({ dineIn: true, pickup: true, qr: true });
  });
  it("refuses the order that isn't offered, and only that one", () => {
    const outlet = { pickupOn: false };
    expect(() => requireService({}, outlet, "pickup")).toThrow(/pickup/);
    expect(() => requireService({}, outlet, "dinein")).not.toThrow();
    expect(() => requireService({ dineInOn: false }, {}, "dinein")).toThrow(/counter/);
  });
});
