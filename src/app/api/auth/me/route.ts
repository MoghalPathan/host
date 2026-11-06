import type { NextRequest } from "next/server";
import { getSession } from "@/lib/auth";
import { jsonError, jsonOk, toApiError } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const session = await getSession(req);
    return jsonOk({ authenticated: Boolean(session), user: session?.user ?? null });
  } catch (err) {
    return jsonError(toApiError(err));
  }
}
