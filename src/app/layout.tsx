import type { Metadata, Viewport } from "next";
import "@fontsource/barlow/400.css";
import "@fontsource/barlow/500.css";
import "@fontsource/barlow/600.css";
import "@fontsource/barlow/700.css";
import "@fontsource/barlow-condensed/400.css";
import "@fontsource/barlow-condensed/500.css";
import "@fontsource/barlow-condensed/600.css";
import "@fontsource/barlow-condensed/700.css";
import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/500.css";
import { CommandPalette } from "@/components/CommandPalette";
import { SITE } from "@/lib/model-info";
import "./globals.css";

// DIN-inspired technical type, self-hosted through @fontsource so builds and runtime
// never depend on a third-party font CDN: Barlow for UI, Barlow Condensed for display
// headlines, JetBrains Mono for code, telemetry labels and data.

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || SITE.fallbackOrigin),
  title: {
    default: SITE.title,
    template: "%s · QrioSera Platform",
  },
  description: SITE.description,
  applicationName: SITE.product,
  authors: [{ name: SITE.author, url: SITE.portfolioUrl }],
  keywords: [
    "QrioSera",
    "QrioSera-1",
    "QrioSera API",
    "language model API",
    "text generation API",
    "story generation",
    "developer platform",
    "API keys",
    "TinyStories",
  ],
  openGraph: {
    type: "website",
    siteName: SITE.product,
    title: SITE.title,
    description: SITE.description,
  },
  twitter: {
    card: "summary_large_image",
    title: SITE.title,
    description: SITE.description,
  },
};

export const viewport: Viewport = {
  themeColor: "#050506",
  colorScheme: "dark",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="flex min-h-full flex-col bg-paper text-ink">
        {children}
        <CommandPalette />
      </body>
    </html>
  );
}
