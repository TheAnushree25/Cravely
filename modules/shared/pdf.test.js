import { describe, expect, it } from "vitest";
import { makePdf, pdfResponse, scriptRuns } from "./pdf";

const pages = (buffer) => (buffer.toString("latin1").match(/\/Type \/Page\b(?!s)/g) || []).length;

describe("PDF files", () => {
  it("gives each script its own font and keeps spaces with the word", () => {
    expect(scriptRuns("Masala चाय ₹60").map((r) => [r.script, r.text])).toEqual([
      [null, "Masala "], ["NotoSansDevanagari-Regular", "चाय "], [null, "₹60"],
    ]);
    expect(scriptRuns("a\u0000b")).toEqual([{ script: null, text: "a b" }]);
    expect(scriptRuns(null)).toEqual([]);
  });
  it("writes a one-page receipt with rupees and local names", async () => {
    const file = await makePdf({ title: "Receipt" }, (p) => {
      p.heading("Café Alpha"); p.text("মসলা চা · ಕಾಫಿ · காபி · కాఫీ", { muted: true }); p.rule();
      p.pair("1 × Filter coffee", "₹120"); p.pair("Total", "₹126.50", { bold: true });
    });
    expect(file.subarray(0, 5).toString()).toBe("%PDF-");
    expect(pages(file)).toBe(1);
    expect(file.toString("latin1")).toContain("NotoSansBengali");
  });
  it("carries a long table on to more pages", async () => {
    const file = await makePdf({ title: "Report" }, (p) => p.table([{ label: "Bill", width: 2 }, { label: "Amount", end: true }], Array.from({ length: 120 }, (_, i) => [`INV-${i}`, `₹${i}`])));
    expect(pages(file)).toBeGreaterThan(2);
  });
  it("cleans the file name", () => {
    expect(pdfResponse(Buffer.from(""), 'a"b\r\nc').headers.get("content-disposition")).toBe('attachment; filename="a-b-c.pdf"');
  });
});
