// Resolves the canonical public origin for metadata, docs examples and dashboard snippets.
// NEXT_PUBLIC_SITE_URL wins; otherwise the incoming request host is used.

// Server-only helpers for request-aware URLs (used in server components for code samples).

import { headers } from "next/headers";
import { SITE } from "./model-info";

/**
 * Absolute origin of the current deployment: NEXT_PUBLIC_SITE_URL when set (recommended
 * in production), otherwise derived from the incoming request (so localhost examples show
 * http://localhost:3000 and preview deployments show their own URL).
 */
export async function getBaseUrl(): Promise<string> {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/+$/, "");
  if (configured) return configured;
  try {
    const h = await headers();
    const host = h.get("x-forwarded-host")?.split(",")[0].trim() || h.get("host");
    if (!host) return SITE.fallbackOrigin;
    const proto = h.get("x-forwarded-proto")?.split(",")[0].trim() || (host.startsWith("localhost") || host.startsWith("127.0.0.1") ? "http" : "https");
    return `${proto}://${host}`;
  } catch {
    return SITE.fallbackOrigin;
  }
}

/** Only allow same-site relative redirect targets like `/dashboard/keys`. */
export function safeNextPath(value: string | null | undefined, fallback = "/dashboard"): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return fallback;
  if (value.includes("://")) return fallback;
  return value;
}
