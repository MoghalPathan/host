import { timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";
import { getDb } from "@/lib/db";
import { ApiError, jsonError, jsonOk, readJsonBody, toApiError } from "@/lib/http";
import {
  moderateShowcaseItem,
  type ShowcaseModerationAction,
} from "@/lib/showcase";

// Operator-only moderation hook, authenticated with the MODERATION_TOKEN header instead of a
// user session (there is no moderator role). Works with curl:
//   curl -X POST -H "x-moderation-token: $TOKEN" -H "Content-Type: application/json" \
//        -d '{"action":"hide","reason":"Spam"}' https://…/api/showcase/pub_…/moderate

function tokenMatches(provided: string | null, expected: string): boolean {
  if (!provided) return false;
  const left = Buffer.from(provided, "utf8");
  const right = Buffer.from(expected, "utf8");
  return left.length === right.length && timingSafeEqual(left, right);
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const expected = process.env.MODERATION_TOKEN?.trim() ?? "";
    if (!expected) {
      throw new ApiError(
        503,
        "api_error",
        "moderation_unconfigured",
        "Moderation is not configured on this deployment (set MODERATION_TOKEN).",
      );
    }
    if (!tokenMatches(req.headers.get("x-moderation-token"), expected)) {
      throw new ApiError(401, "authentication_error", "invalid_moderation_token", "A valid moderation token is required.");
    }
    const { id } = await ctx.params;
    const body = await readJsonBody(req, 8_192);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      throw new ApiError(400, "invalid_request_error", "invalid_body", "Send a JSON object with an action.");
    }
    const raw = body as Record<string, unknown>;
    const action = raw.action;
    if (action !== "hide" && action !== "unhide" && action !== "dismiss_reports") {
      throw new ApiError(
        400,
        "invalid_request_error",
        "invalid_action",
        "Action must be “hide”, “unhide” or “dismiss_reports”.",
      );
    }
    const db = await getDb();
    const result = await moderateShowcaseItem(db, id, action as ShowcaseModerationAction, raw.reason);
    return jsonOk(result);
  } catch (err) {
    return jsonError(toApiError(err));
  }
}
