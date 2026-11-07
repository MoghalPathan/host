import type { NextRequest } from "next/server";
import { requireSession } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { ApiError, jsonError, jsonOk, toApiError } from "@/lib/http";
import { revokeApiKey } from "@/lib/keys";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession(req);
    const { id } = await ctx.params;
    const db = await getDb();
    const key = await revokeApiKey(db, session.user.id, id);
    if (!key) {
      throw new ApiError(404, "invalid_request_error", "key_not_found", "API key not found.");
    }
    return jsonOk({ key });
  } catch (err) {
    return jsonError(toApiError(err));
  }
}
