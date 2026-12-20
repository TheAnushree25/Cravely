"use client";

import { useEffect, useState } from "react";
import { Problem } from "@/components/console/kit";
import { primary, secondary } from "@/components/diner/table/TableFrame";

const pdfFile = (parts, name) => new File(parts, `${name}.pdf`, { type: "application/pdf" });

function save(file) {
  const link = Object.assign(document.createElement("a"), { href: URL.createObjectURL(file), download: file.name });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}

// Hands the PDF itself to the phone's own share menu, never a link: the page behind a link
// only opens for this guest. Where a browser can't share files, the PDF is saved instead.
export default function ReceiptActions({ href, name }) {
  const [shares, setShares] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => setShares(!!navigator.canShare?.({ files: [pdfFile([""], "receipt")] })), []);

  async function hand() {
    setBusy(true); setError("");
    let file = null;
    try {
      const res = await fetch(href);
      if (!res.ok) throw new Error();
      file = pdfFile([await res.blob()], name);
      if (shares) await navigator.share({ files: [file], title: name });
      else save(file);
    } catch (e) {
      if (e.name === "AbortError") { /* the guest closed the share menu */ }
      else if (file) save(file);
      else setError("The PDF couldn’t be made. Check your connection and try again.");
    }
    setBusy(false);
  }
  return (
    <>
      <Problem error={error} className="mb-3" />
      <button type="button" className={primary} disabled={busy} onClick={hand}>{busy ? "One moment…" : shares ? "Share as PDF" : "Save as PDF"}</button>
      <button type="button" className={`${secondary} w-full`} onClick={() => window.print()}>Print</button>
    </>
  );
}
