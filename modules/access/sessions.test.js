import { describe, expect, it } from "vitest";
import { applySession, applyToken, audienceForRole } from "./sessions";

describe("session claims", () => {
  it("separates audiences", () => {
    expect(audienceForRole("customer")).toBe("diner");
    expect(audienceForRole("cashier")).toBe("staff");
    expect(audienceForRole("superadmin")).toBe("platform");
  });
  it("does not extend signedInAt on refresh", () => {
    const token = applyToken({}, { id: "u1", role: "owner", tenantId: "t1", sessionEpoch: 2 });
    const first = token.signedInAt;
    const session = applySession({ user: {} }, token);
    expect(session.user.epoch).toBe(2);
    expect(session.user.signedInAt).toBe(first);
    expect(token.signedInAt).toBe(first);
  });
});
