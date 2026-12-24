import type { NextRequest } from "next/server";
import { requireSession, type ActiveSession } from "@/lib/auth";
import { dbGet, getDb } from "@/lib/db";
import type { PlaygroundResponse } from "@/lib/dto";
import { API_LIMITS, callUpstream, parseGenerationParams } from "@/lib/gateway";
import { ApiError, jsonError, jsonOk, newId, rateLimitHeaders, readJsonBody, toApiError } from "@/lib/http";
import { type ApiKeyRow } from "@/lib/keys";
import { MODEL } from "@/lib/model-info";
import { checkAccountPlaygroundLimit, checkKeyRateLimits } from "@/lib/rate-limit";
import { countTokens } from "@/lib/tokenizer";
import { logRequest, promptPreview } from "@/lib/usage";

export const dynamic = "force-dynamic";
export const maxDuration = 110;

/**
 * Session-authenticated generation for the playground. Uses the selected API key when
 * one is supplied (or the newest active key), otherwise attributes the request to the
 * account. Every call is rate-limited, logged and visible on the Usage page.
 */
export async function POST(req: NextRequest) {
  const started = Date.now();
  const genId = newId("gen");

  let db: Awaited<ReturnType<typeof getDb>> | null = null;
  let session: ActiveSession | null = null;
  let keyId: string | null = null;
  let keyName: string | null = null;
  let keyPrefix: string | null = null;
  let promptTokens = 0;
  let preview: string | null = null;

  try {
    session = await requireSession(req);
    db = await getDb();
    const body = await readJsonBody(req);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      throw new ApiError(400, "invalid_request_error", "invalid_request", "Request body must be a JSON object.");
    }
    const raw = body as Record<string, unknown>;

    // Resolve which key owns this request: explicit key_id, else newest active key, else none.
    let key: ApiKeyRow | null = null;
    const wantedKeyId = typeof raw.key_id === "string" && raw.key_id.length > 0 ? raw.key_id : null;
    if (wantedKeyId) {
      key = await dbGet<ApiKeyRow>(
        db,
        "SELECT * FROM api_keys WHERE id = ? AND user_id = ? AND revoked_at IS NULL LIMIT 1",
        [wantedKeyId, session.user.id],
      );
      if (!key) {
        throw new ApiError(
          400,
          "invalid_request_error",
          "invalid_key",
          "That API key was revoked or does not belong to your account. Pick another key.",
          { param: "key_id" },
        );
      }
    } else {
      key = await dbGet<ApiKeyRow>(
        db,
        "SELECT * FROM api_keys WHERE user_id = ? AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1",
        [session.user.id],
      );
    }
    keyId = key?.id ?? null;
    keyName = key?.name ?? null;
    keyPrefix = key?.prefix ?? null;

    const params = parseGenerationParams(raw, API_LIMITS);
    preview = promptPreview(params.prompt);
    promptTokens = countTokens(params.prompt);

    const rate = key
      ? await checkKeyRateLimits(db, key)
      : await checkAccountPlaygroundLimit(db, session.user.id);

    const out = await callUpstream(params);
    const latencyMs = Date.now() - started;

    await logRequest(db, {
      id: genId,
      userId: session.user.id,
      keyId,
      keyName,
      keyPrefix,
      source: "playground",
      status: 200,
      promptTokens,
      completionTokens: out.completionTokens,
      latencyMs,
      promptPreview: preview,
    });

    const payload: PlaygroundResponse = {
      id: genId,
      object: "generation",
      model: MODEL.id,
      created: Math.floor(Date.now() / 1000),
      prompt: params.prompt,
      text: out.continuation,
      finish_reason: out.finishReason,
      usage: {
        prompt_tokens: promptTokens,
        completion_tokens: out.completionTokens,
        total_tokens: promptTokens + out.completionTokens,
      },
      latency_ms: latencyMs,
      key: key ? { id: key.id, name: key.name, prefix: key.prefix, last4: key.last4 } : null,
    };

    return jsonOk(payload, {
      headers: rateLimitHeaders(rate.limit, rate.remaining, rate.resetSeconds),
    });
  } catch (err) {
    const apiErr = toApiError(err);
    if (db && session) {
      await logRequest(db, {
        id: genId,
        userId: session.user.id,
        keyId,
        keyName,
        keyPrefix,
        source: "playground",
        status: apiErr.status,
        errorCode: apiErr.code,
        promptTokens,
        latencyMs: Date.now() - started,
        promptPreview: preview,
      });
    }
    return jsonError(apiErr, genId);
  }
}
