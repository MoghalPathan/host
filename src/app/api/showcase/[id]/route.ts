import type { NextRequest } from "next/server";
import { requireSession } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { ApiError, jsonError, jsonOk, toApiError } from "@/lib/http";
import { deleteShowcaseItem } from "@/lib/showcase";

export const dynamic = "force-dynamic";

/** Removes a showcase story. Only the user who published it can delete it. */
export async function DELETE(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession(req);
    const { id } = await ctx.params;
    const db = await getDb();
    const removed = await deleteShowcaseItem(db, session.user.id, id);
    if (!removed) {
      throw new ApiError(404, "invalid_request_error", "showcase_not_found", "Showcase story not found.");
    }
    return jsonOk({ ok: true });
  } catch (err) {
    return jsonError(toApiError(err));
  }
}
