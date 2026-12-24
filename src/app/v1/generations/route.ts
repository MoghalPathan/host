import { getDb } from "@/lib/db";
import type { GenerationResponse } from "@/lib/dto";
import { API_LIMITS, callUpstream, parseGenerationParams } from "@/lib/gateway";
import {
  ApiError,
  CORS_HEADERS,
  corsPreflight,
  jsonError,
  jsonOk,
  newId,
  rateLimitHeaders,
  readJsonBody,
  toApiError,
} from "@/lib/http";
import { authenticateApiKey, extractBearerKey, type ApiKeyRow } from "@/lib/keys";
import { MODEL } from "@/lib/model-info";
import { checkKeyRateLimits } from "@/lib/rate-limit";
import { countTokens } from "@/lib/tokenizer";
import { logRequest, promptPreview } from "@/lib/usage";

export const dynamic = "force-dynamic";
export const maxDuration = 110;

export function OPTIONS() {
  return corsPreflight();
}

/**
 * POST /v1/generations — the public, key-authenticated generation endpoint.
 *
 *   Authorization: Bearer qs_live_...
 *   { "prompt": "Once upon a time", "max_new_tokens": 200, "temperature": 0.8, "top_k": 40 }
 *
 * Returns the continuation (not the prompt) plus usage. Every authenticated call is
 * rate-limited per key + account and written to the caller's request log.
 */
export async function POST(req: Request) {
  const started = Date.now();
  const genId = newId("gen");
  let db: Awaited<ReturnType<typeof getDb>> | null = null;
  let auth: { key: ApiKeyRow } | null = null;
  let promptTokens = 0;
  let preview: string | null = null;

  try {
    const rawKey = extractBearerKey(req);
    db = await getDb();
    const key = await authenticateApiKey(db, rawKey);
    if (!key) {
      throw new ApiError(
        401,
        "authentication_error",
        "invalid_api_key",
        "Invalid or revoked API key. Check the key value or create a new one in your dashboard.",
        { headers: { "WWW-Authenticate": 'Bearer realm="qriosera", error="invalid_token"' } },
      );
    }
    auth = { key };

    const body = await readJsonBody(req);
    const params = parseGenerationParams(body, API_LIMITS);
    preview = promptPreview(params.prompt);
    promptTokens = countTokens(params.prompt);

    const rate = await checkKeyRateLimits(db, key);
    const out = await callUpstream(params);
    const latencyMs = Date.now() - started;

    await logRequest(db, {
      id: genId,
      userId: key.user_id,
      keyId: key.id,
      keyName: key.name,
      keyPrefix: key.prefix,
      source: "api",
      status: 200,
      promptTokens,
      completionTokens: out.completionTokens,
      latencyMs,
      promptPreview: preview,
    });

    const payload: GenerationResponse = {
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
    };

    return jsonOk(payload, {
      status: 200,
      headers: {
        ...CORS_HEADERS,
        "x-request-id": genId,
        ...rateLimitHeaders(rate.limit, rate.remaining, rate.resetSeconds),
      },
    });
  } catch (err) {
    const apiErr = toApiError(err);
    // Unauthenticated attempts (no/invalid key) are not logged to anyone's usage.
    if (db && auth) {
      await logRequest(db, {
        id: genId,
        userId: auth.key.user_id,
        keyId: auth.key.id,
        keyName: auth.key.name,
        keyPrefix: auth.key.prefix,
        source: "api",
        status: apiErr.status,
        errorCode: apiErr.code,
        promptTokens,
        latencyMs: Date.now() - started,
        promptPreview: preview,
      });
    }
    return jsonError(apiErr, genId, CORS_HEADERS);
  }
}
