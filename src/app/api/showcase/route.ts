import type { NextRequest } from "next/server";
import { getSession, requireSession } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { jsonError, jsonOk, readJsonBody, toApiError } from "@/lib/http";
import { createShowcaseItem, listShowcase } from "@/lib/showcase";

export const dynamic = "force-dynamic";

/** Public gallery of stories users chose to publish from the playground. */
export async function GET(req: NextRequest) {
  try {
    const session = await getSession(req);
    const db = await getDb();
    const items = await listShowcase(db, session?.user.id ?? null, 60);
    return jsonOk({ items });
  } catch (err) {
    return jsonError(toApiError(err));
  }
}

/**
 * Publishes a successful playground run to the showcase. Requires a session.
 * Body: { title?, prompt, continuation, params?: { max_new_tokens, temperature, top_k } }
 */
export async function POST(req: NextRequest) {
  try {
    const session = await requireSession(req);
    const body = await readJsonBody(req, 16_384);
    const db = await getDb();
    const item = await createShowcaseItem(db, session.user, body);
    return jsonOk({ item }, { status: 201 });
  } catch (err) {
    return jsonError(toApiError(err));
  }
}
