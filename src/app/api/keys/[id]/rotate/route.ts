import type { NextRequest } from "next/server";
import { requireSession } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { ApiError, jsonError, jsonOk, toApiError } from "@/lib/http";
import { rotateApiKey } from "@/lib/keys";

export const dynamic = "force-dynamic";

/**
 * Rotates an active API key: issues a new secret for the same key id and returns it once.
 * The previous secret stops authenticating immediately.
 */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession(req);
    const { id } = await ctx.params;
    const db = await getDb();
    const rotated = await rotateApiKey(db, session.user.id, id);
    if (!rotated) {
      throw new ApiError(404, "invalid_request_error", "key_not_found", "API key not found.");
    }
    return jsonOk(rotated);
  } catch (err) {
    return jsonError(toApiError(err));
  }
}
