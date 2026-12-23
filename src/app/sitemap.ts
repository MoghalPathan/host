// Public, indexable routes. Auth and dashboard screens stay out of the sitemap.

import type { MetadataRoute } from "next";
import { SITE } from "@/lib/model-info";

const ORIGIN = (process.env.NEXT_PUBLIC_SITE_URL || SITE.fallbackOrigin).replace(/\/+$/, "");

const DOC_PAGES = [
  "/docs/authentication",
  "/docs/generations",
  "/docs/tokenize",
  "/docs/models",
  "/docs/rate-limits",
  "/docs/errors",
  "/docs/examples",
  "/docs/training",
];

type Entry = {
  path: string;
  changeFrequency: "daily" | "weekly" | "monthly";
  priority: number;
};

const PAGES: Entry[] = [
  { path: "/", changeFrequency: "weekly", priority: 1.0 },
  { path: "/docs", changeFrequency: "weekly", priority: 0.9 },
  { path: "/playground", changeFrequency: "weekly", priority: 0.8 },
  { path: "/model", changeFrequency: "daily", priority: 0.8 },
  { path: "/showcase", changeFrequency: "daily", priority: 0.6 },
  { path: "/status", changeFrequency: "daily", priority: 0.6 },
  { path: "/changelog", changeFrequency: "weekly", priority: 0.5 },
  ...DOC_PAGES.map((path) => ({ path, changeFrequency: "monthly" as const, priority: 0.7 })),
];

/** Canonical origin the sitemap points at. */
export function sitemapOrigin(): string {
  return ORIGIN;
}

export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date();
  return PAGES.map((page) => ({
    url: page.path === "/" ? `${ORIGIN}/` : `${ORIGIN}${page.path}`,
    lastModified,
    changeFrequency: page.changeFrequency,
    priority: page.priority,
  }));
}
