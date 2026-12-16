// Platform liveness for the reverse proxy and uptime checks.
// `/health` on the public host is reserved for the model server (existing API contract),
// so the platform exposes its own probe here as well.

import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export function GET() {
  return NextResponse.json(
    { ok: true, service: "qriosera-platform", checked_at: Date.now() },
    { headers: { "Cache-Control": "no-store" } },
  );
}
