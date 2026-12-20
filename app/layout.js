import "./globals.css";
import localFont from "next/font/local";
import { Providers } from "@/components/Providers";

// The fonts are part of the project, so a build never waits for another server. Each comes in
// two files: the common letters, and the rarer ones together with the rupee sign.
const sans = localFont({
  src: "../assets/fonts/inter-latin.woff2", weight: "100 900", variable: "--font-sans", display: "swap", adjustFontFallback: false,
  declarations: [{ prop: "unicode-range", value: "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD" }],
});
const sansMore = localFont({
  src: "../assets/fonts/inter-latin-ext.woff2", weight: "100 900", variable: "--font-sans-more", display: "swap",
  declarations: [{ prop: "unicode-range", value: "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C4,U+2113,U+2C60-2C7F,U+A720-A7FF" }],
});
// An editorial serif for headings and the big numbers.
const serif = localFont({
  src: [
    { path: "../assets/fonts/fraunces-latin.woff2", weight: "400 700", style: "normal" },
    { path: "../assets/fonts/fraunces-italic-latin.woff2", weight: "400 700", style: "italic" },
  ],
  variable: "--font-serif", display: "swap", adjustFontFallback: false,
  declarations: [{ prop: "unicode-range", value: "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD" }],
});
const serifMore = localFont({
  src: [
    { path: "../assets/fonts/fraunces-latin-ext.woff2", weight: "400 700", style: "normal" },
    { path: "../assets/fonts/fraunces-italic-latin-ext.woff2", weight: "400 700", style: "italic" },
  ],
  variable: "--font-serif-more", display: "swap", adjustFontFallback: "Times New Roman",
  declarations: [{ prop: "unicode-range", value: "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C4,U+2113,U+2C60-2C7F,U+A720-A7FF" }],
});

const about = "A café's own ordering app: scan a table, order, pay, earn points. With the till, kitchen screen and guest list behind it. No commission.";

export const metadata = {
  // Shared links need full addresses for their picture.
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || process.env.NEXTAUTH_URL || "http://localhost:3000"),
  title: "Cravely",
  description: about,
  openGraph: {
    title: "Cravely: your café, your brand, zero commission", description: about,
    images: [{ url: "/brand/cravely-og.png", width: 1200, height: 630, alt: "Cravely" }],
  },
  twitter: { card: "summary_large_image", images: ["/brand/cravely-og.png"] },
};

export const viewport = {
  themeColor: "#761631",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" className={`${sans.variable} ${sansMore.variable} ${serif.variable} ${serifMore.variable}`}>
      <body className="font-sans">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
