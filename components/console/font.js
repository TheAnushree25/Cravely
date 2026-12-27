import localFont from "next/font/local";

// Poppins, the type of both consoles. It is part of the project (assets/fonts, SIL Open Font
// License), so a build never waits for another server, and only console pages load it.
export const consoleFont = localFont({
  src: [
    { path: "../../assets/fonts/poppins-latin-400.woff2", weight: "400", style: "normal" },
    { path: "../../assets/fonts/poppins-latin-500.woff2", weight: "500", style: "normal" },
    { path: "../../assets/fonts/poppins-latin-600.woff2", weight: "600", style: "normal" },
    { path: "../../assets/fonts/poppins-latin-700.woff2", weight: "700", style: "normal" },
  ],
  variable: "--font-console",
  display: "swap",
});
