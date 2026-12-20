import { describe, expect, it } from "vitest";
import { parseCsv, toCsv } from "./csv";

describe("csv", () => {
  it("parses quoted commas and escaped quotes", () => {
    const rows = parseCsv('name,desc\n"Latte, large","He said ""hi"""\n');
    expect(rows).toEqual([["name", "desc"], ["Latte, large", 'He said "hi"']]);
  });

  it("escapes formula cells on export", () => {
    expect(toCsv([{ name: "=1+1" }], [{ key: "name", label: "Name" }])).toContain("'=1+1");
  });
});
