import type { Metadata } from "next";
import { Cormorant_Garamond, Inter, JetBrains_Mono } from "next/font/google";
import brand from "../src/brand.json";

import "./globals.css";
import "./tools.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

const jetBrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
  display: "swap",
});

const displayFallback = Cormorant_Garamond({
  variable: "--font-display-fallback",
  subsets: ["latin"],
  weight: ["500", "600"],
  display: "swap",
});

const siteDomain = process.env.VERCEL_PROJECT_PRODUCTION_URL ?? "regexile-pi.vercel.app";
const { share, symbol } = brand;
const socialImage = { url: `/brand/${share.file}`, width: share.width, height: share.height, alt: "Regexile" };

export const metadata: Metadata = {
  metadataBase: new URL(`https://${siteDomain}`),
  title: {
    default: "Regexile — PoE2 filters, farms and builds",
    template: "%s | Regexile",
  },
  description:
    "Ready-to-copy Path of Exile 2 regex patterns and operational farming guides for maps, tablets, Ritual, Expedition, Delirium, Breach and more.",
  applicationName: "Regexile",
  icons: {
    icon: { url: `/brand/${symbol.file}`, type: "image/svg+xml", sizes: "any" },
    apple: { url: "/brand/regexile-apple-touch-180-v1.png", type: "image/png", sizes: "180x180" },
  },
  appleWebApp: {
    title: "Regexile",
  },
  openGraph: { type: "website", siteName: "Regexile", images: [socialImage] },
  twitter: { card: "summary_large_image", images: [socialImage] },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${inter.variable} ${jetBrainsMono.variable} ${displayFallback.variable}`}>
      <body>
        <div className="root">{children}</div>
      </body>
    </html>
  );
}
