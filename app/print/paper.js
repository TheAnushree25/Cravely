import { requireStaff } from "@/modules/access/guard";

// The frame every printed paper shares: black on white, as wide as the outlet's printer.
export function Paper({ width = 80, children }) {
  return (
    <main className="paper">
      {children}
      <style>{`
        html, body { background: #fff; }
        .paper { width: ${width - 8}mm; margin: 0 auto; padding: 4mm 0; color: #000; font: 500 ${width === 58 ? 11 : 12.5}px/1.45 var(--font-sans), system-ui, sans-serif; font-variant-numeric: tabular-nums; }
        .paper h1 { margin: 0; font: 600 ${width === 58 ? 17 : 21}px/1.2 var(--font-serif), var(--font-serif-more), Georgia, serif; }
        .paper p { margin: 0; overflow-wrap: anywhere; }
        .paper .mid { text-align: center; }
        .paper .row { display: flex; justify-content: space-between; gap: 3mm; }
        .paper .row > :first-child { min-width: 0; overflow-wrap: anywhere; }
        .paper .row > :last-child { text-align: right; white-space: nowrap; }
        .paper .gap { margin-top: 2mm; padding-top: 2mm; border-top: 1px dashed #000; }
        .paper .big { font-size: ${width === 58 ? 16 : 19}px; font-weight: 700; }
        .paper .small { font-size: ${width === 58 ? 10 : 11}px; }
        .paper .mark { margin: 2mm 0 0; padding: 1.2mm; border: 1.5px solid #000; text-align: center; font-weight: 700; letter-spacing: .04em; }
        @media print { @page { margin: 0; size: ${width}mm auto; } .paper { padding: 2mm 0 6mm; } }
      `}</style>
    </main>
  );
}

const Sorry = ({ children }) => <p style={{ padding: 24, fontFamily: "system-ui, sans-serif" }}>{children}</p>;

// Runs a page for signed-in staff, or says in words why it can't be shown.
export async function forStaff(cap, work) {
  try { return (await work(await requireStaff(cap))) || <Sorry>This paper was not found. It may belong to another outlet.</Sorry>; }
  catch (e) {
    if (e?.status === 401) return <Sorry>Please sign in first. <a href="/admin/login">Sign in</a></Sorry>;
    if (e?.status) return <Sorry>{e.message}</Sorry>;
    throw e;
  }
}
