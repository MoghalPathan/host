// GET /v1/openapi.json — machine-readable description of the public API.
// The document itself is built in src/lib/openapi.ts so it can be unit tested.

import { CORS_HEADERS, corsPreflight, jsonOk } from "@/lib/http";
import { buildOpenApiSpec } from "@/lib/openapi";
import { getBaseUrl } from "@/lib/site";

export const dynamic = "force-dynamic";

export function OPTIONS() {
  return corsPreflight();
}

export async function GET() {
  const baseUrl = await getBaseUrl();
  return jsonOk(buildOpenApiSpec(baseUrl), {
    headers: { ...CORS_HEADERS, "Cache-Control": "public, max-age=300, s-maxage=300" },
  });
}
