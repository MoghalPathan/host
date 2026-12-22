// Crawler rules: public site and docs are open; dashboard, auth screens and JSON APIs are not.
// The public OpenAPI document stays reachable for tooling that reads robots.txt.

import type { MetadataRoute } from "next";
import { SITE } from "@/lib/model-info";

const ORIGIN = (process.env.NEXT_PUBLIC_SITE_URL || SITE.fallbackOrigin).replace(/\/+$/, "");

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/v1/openapi.json"],
        disallow: ["/api/", "/dashboard", "/login", "/signup", "/v1/"],
      },
    ],
    sitemap: `${ORIGIN}/sitemap.xml`,
    host: ORIGIN,
  };
}
