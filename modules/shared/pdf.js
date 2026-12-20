import path from "node:path";
import PDFDocument from "pdfkit";

// Receipts, invoices and reports as PDF files. The fonts are Noto Sans (open licence, in
// assets/fonts), so ₹ and names in Indian scripts print properly.

const font = (name) => path.join(process.cwd(), "assets", "fonts", `${name}.ttf`);
const SCRIPTS = [
  ["NotoSansDevanagari-Regular", /[\u0900-\u097F\uA8E0-\uA8FF\u1CD0-\u1CFF]/],
  ["NotoSansBengali-Regular", /[\u0980-\u09FF]/],
  ["NotoSansTamil-Regular", /[\u0B80-\u0BFF]/],
  ["NotoSansTelugu-Regular", /[\u0C00-\u0C7F]/],
  ["NotoSansKannada-Regular", /[\u0C80-\u0CFF]/],
];
const PAGE = { width: 595, margin: 48, bottom: 780 };
const INK = "#33101B", MUTED = "#7A5A62", LINE = "#E1D6CB";

// "Masala चाय ₹60" -> runs that each need one font. Spaces and joiners stay with the
// letters before them, so a word is never split.
export function scriptRuns(value) {
  const runs = [];
  for (const ch of String(value ?? "").replace(/[\u0000-\u001F\u007F]/g, " ")) {
    const found = SCRIPTS.find(([, re]) => re.test(ch))?.[0] || null;
    const last = runs.at(-1);
    if (last && (last.script === found || (last.script && /[\s\u200C\u200D\u0964\u0965]/.test(ch)))) last.text += ch;
    else runs.push({ script: found, text: ch });
  }
  return runs;
}

export async function makePdf({ title, author = "Cravely" }, build) {
  const doc = new PDFDocument({ size: "A4", margin: PAGE.margin, font: font("NotoSans-Regular"), info: { Title: title, Author: author } });
  const chunks = [];
  const done = new Promise((resolve, reject) => { doc.on("data", (c) => chunks.push(c)); doc.on("end", () => resolve(Buffer.concat(chunks))); doc.on("error", reject); });
  const left = PAGE.margin, width = PAGE.width - PAGE.margin * 2;
  let y = PAGE.margin;

  const pick = (run, bold) => doc.font(font(run.script || (bold ? "NotoSans-Bold" : "NotoSans-Regular")));
  const measure = (text, size, bold) => scriptRuns(text).reduce((sum, r) => sum + pick(r, bold).fontSize(size).widthOfString(r.text), 0);
  const put = (text, x, top, size, { bold, color = INK } = {}) => {
    for (const r of scriptRuns(text)) {
      pick(r, bold).fontSize(size).fillColor(color).text(r.text, x, top, { lineBreak: false, baseline: "alphabetic" });
      x += doc.widthOfString(r.text);
    }
  };
  const wrap = (text, size, bold, max) => {
    const lines = [];
    for (const part of String(text ?? "").split("\n")) {
      let line = "";
      for (let word of part.split(/ +/)) {
        while (measure(word, size, bold) > max && word.length > 1) { // one very long word
          let n = word.length; while (n > 1 && measure(word.slice(0, n), size, bold) > max) n--;
          if (line) { lines.push(line); line = ""; }
          lines.push(word.slice(0, n)); word = word.slice(n);
        }
        const next = line ? `${line} ${word}` : word;
        if (line && measure(next, size, bold) > max) { lines.push(line); line = word; } else line = next;
      }
      lines.push(line);
    }
    return lines;
  };
  const room = (h) => { if (y + h > PAGE.bottom) { doc.addPage(); y = PAGE.margin; return true; } return false; };

  const page = {
    text(value, { size = 10, bold = false, muted = false, gap = 3 } = {}) {
      const h = size * 1.45;
      for (const line of wrap(value, size, bold, width)) { room(h); put(line, left, y + size, size, { bold, color: muted ? MUTED : INK }); y += h; }
      y += gap;
    },
    heading: (value) => page.text(value, { size: 18, bold: true, gap: 4 }),
    sub: (value) => { y += 8; room(40); page.text(value, { size: 12, bold: true, gap: 4 }); },
    gap(n = 10) { y += n; },
    rule() { room(12); y += 5; doc.moveTo(left, y).lineTo(left + width, y).lineWidth(0.7).strokeColor(LINE).stroke(); y += 7; },
    // A label on the left and an amount on the right.
    pair(label, value, { size = 10, bold = false, muted = false } = {}) {
      const color = muted ? MUTED : INK, w = measure(value, size, bold), h = size * 1.6;
      const lines = wrap(label, size, bold, width - w - 16);
      room(h * lines.length);
      put(value, left + width - w, y + size, size, { bold, color });
      for (const line of lines) { put(line, left, y + size, size, { bold, color }); y += h; }
    },
    // columns: [{ label, width: share of the page, end: right-aligned }], rows: arrays of text
    table(columns, rows, { size = 9 } = {}) {
      const total = columns.reduce((s, c) => s + (c.width || 1), 0);
      const widths = columns.map((c) => ((c.width || 1) / total) * width);
      const line = (cells, opts) => {
        const wrapped = cells.map((c, i) => wrap(c, size, opts.bold, widths[i] - 8));
        const h = Math.max(...wrapped.map((w) => w.length)) * size * 1.45 + 5;
        if (room(h) && !opts.head) head();
        let x = left;
        wrapped.forEach((lines, i) => {
          lines.forEach((t, n) => put(t, columns[i].end ? x + widths[i] - measure(t, size, opts.bold) : x, y + size + n * size * 1.45, size, opts));
          x += widths[i];
        });
        y += h;
      };
      const head = () => { line(columns.map((c) => c.label), { bold: true, color: MUTED, head: true }); page.rule(); };
      head();
      for (const row of rows) line(row, {});
    },
  };

  await build(page);
  doc.end();
  return done;
}

export function pdfResponse(buffer, name) {
  const safe = String(name || "document").replace(/[^\w.-]+/g, "-").slice(0, 80);
  return new Response(buffer, { headers: {
    "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${safe}.pdf"`, "Cache-Control": "private, no-store",
  } });
}
