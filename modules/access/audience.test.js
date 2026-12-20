import { expect, it } from "vitest";
import { audienceFilter } from "./audience";

it("uses a specific café audience for preview and publication", () => {
  expect(audienceFilter("status:trial")).toEqual({ status: "trial" });
  expect(audienceFilter("plan:premium")).toEqual({ plan: "premium" });
  expect(audienceFilter("all")).toEqual({});
  for (const invalid of ["status:", "", "unknown", "plan: ", null]) expect(() => audienceFilter(invalid)).toThrow();
});
