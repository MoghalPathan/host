import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import { GeistSerif } from "geist/font/serif";
import { SITE } from "@/lib/model-info";
import "./globals.css";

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
  themeColor: "#faf9f6",
  colorScheme: "light",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${GeistSans.variable} ${GeistMono.variable} ${GeistSerif.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col bg-paper text-ink">{children}</body>
    </html>
  );
}
