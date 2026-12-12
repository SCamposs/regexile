import type { Metadata } from "next";
import { Cormorant_Garamond, Inter, JetBrains_Mono } from "next/font/google";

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

export const metadata: Metadata = {
  title: {
    default: "Regexile — PoE2 filters, farms and builds",
    template: "%s | Regexile",
  },
  description:
    "Ready-to-copy Path of Exile 2 regex patterns and operational farming guides for maps, tablets, Ritual, Expedition, Delirium, Breach and more.",
  applicationName: "Regexile",
  appleWebApp: {
    title: "Regexile",
  },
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
