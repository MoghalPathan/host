import type { NextRequest } from "next/server";
import { requireSession } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { jsonError, jsonOk, toApiError } from "@/lib/http";
import { deleteApiKey } from "@/lib/keys";

export const dynamic = "force-dynamic";

export async function DELETE(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession(req);
    const { id } = await ctx.params;
    const db = await getDb();
    await deleteApiKey(db, session.user.id, id);
    return jsonOk({ ok: true });
  } catch (err) {
    return jsonError(toApiError(err));
  }
}
