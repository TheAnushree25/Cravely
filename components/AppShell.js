"use client";

import { fontFamily, fontName } from "@/modules/branding/variants";
import BottomNav from "./BottomNav";
import CartBar from "./CartBar";
import { useBrand } from "./Providers";

// One phone-wide column, in the middle on a large screen, in the café's own font. `action` is
// the page's main button: it stays in reach at the bottom and takes the place of the navigation.
// With `fill` the page is one screen tall above the bars at the bottom, whatever they hold.
export default function AppShell({ children, nav = true, action = null, fill = false }) {
  const { brand } = useBrand();
  const own = fontName(brand.font) === "Inter" ? undefined : { fontFamily: fontFamily(brand.font) };
  return (
    <div className="app-shell flex flex-col" style={own}>
      <div className={fill ? "flex flex-1 flex-col" : "flex-1"}>{children}</div>
      {action ? (
        <div className="sticky bottom-0 z-40 border-t border-line/60 bg-white/95 px-5 pb-[max(14px,env(safe-area-inset-bottom))] pt-3.5 backdrop-blur-md print:hidden">{action}</div>
      ) : nav && (
        <div className="sticky bottom-0 z-40 print:hidden"><CartBar /><BottomNav /></div>
      )}
    </div>
  );
}
