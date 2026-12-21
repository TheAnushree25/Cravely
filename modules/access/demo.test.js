import { afterEach, describe, expect, it, vi } from "vitest";
import { cafeEntry, selectedSlug } from "./demo";
import { tableUrl } from "@/modules/tables/codes";

describe("single-host café selection", () => {
  afterEach(() => vi.unstubAllEnvs());
  it("only honours configured choices and only on shared demo hosts", () => {
    vi.stubEnv("NEXTAUTH_URL", "https://shared.example");
    vi.stubEnv("BASE_DOMAIN", "cafes.example");
    vi.stubEnv("DEFAULT_TENANT_SLUG", "first");
    vi.stubEnv("DEMO_CAFE_SLUGS", "second");
    expect(selectedSlug("shared.example", "second")).toBe("second");
    expect(selectedSlug("shared.example", "third")).toBe("first");
    expect(selectedSlug("a.cafes.example", "second")).toBe("a");
    expect(selectedSlug("unknown.example", "second")).toBeNull();
    expect(selectedSlug("super.cafes.example", "second")).toBeNull();
    expect(cafeEntry("second", "shared.example")).toBe("https://shared.example/c/second");
    for (const slug of ["first", "second"]) {
      expect(tableUrl({ host: "shared.example", slug, code: "abc" })).toBe("https://shared.example/c/" + slug + "/t/abc");
    }
  });
});
