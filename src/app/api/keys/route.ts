import type { NextRequest } from "next/server";
import { requireSession } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { jsonError, jsonOk, readJsonBody, toApiError } from "@/lib/http";
import { createApiKey, listApiKeys } from "@/lib/keys";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const session = await requireSession(req);
    const db = await getDb();
    const keys = await listApiKeys(db, session.user.id);
    return jsonOk({ keys });
  } catch (err) {
    return jsonError(toApiError(err));
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await requireSession(req);
    // An empty body is allowed and produces a key with the default name.
    const body = await readJsonBody(req, 8_192, { allowEmpty: true });
    const rawName =
      body && typeof body === "object" && !Array.isArray(body)
        ? (body as Record<string, unknown>).name
        : undefined;
    const db = await getDb();
    const created = await createApiKey(db, session.user.id, rawName);
    return jsonOk(created, { status: 201 });
  } catch (err) {
    return jsonError(toApiError(err));
  }
}
