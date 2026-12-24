import type { NextRequest } from "next/server";
import { sha256Hex } from "@/lib/auth";
import { getDb } from "@/lib/db";
import type { DemoResponse } from "@/lib/dto";
import { DEMO_LIMITS, callUpstream, parseGenerationParams } from "@/lib/gateway";
import { clientIp, jsonError, jsonOk, newId, rateLimitHeaders, readJsonBody, toApiError } from "@/lib/http";
import { checkDemoRateLimit } from "@/lib/rate-limit";
import { countTokens } from "@/lib/tokenizer";
import { logRequest } from "@/lib/usage";

export const dynamic = "force-dynamic";
export const maxDuration = 110;

/** Hashes the caller's IP so the public demo can rate-limit without storing raw IPs. */
function demoClientHash(req: NextRequest): string {
  const salt = process.env.DEMO_RATE_SALT || process.env.SESSION_SECRET || "qriosera-demo-salt";
  return sha256Hex(`${salt}:${clientIp(req)}`);
}

/**
 * Public, unauthenticated demo used on the landing page: 6 generations per 5 minutes
 * per IP, shorter prompt and output limits. Not part of the documented API surface.
 */
export async function POST(req: NextRequest) {
  const started = Date.now();
  const genId = newId("gen");
  const clientHash = demoClientHash(req);
  const promptTokensRef = { value: 0 };

  let db: Awaited<ReturnType<typeof getDb>> | null = null;
  try {
    db = await getDb();
    const body = await readJsonBody(req);
    const params = parseGenerationParams(body, DEMO_LIMITS);
    promptTokensRef.value = countTokens(params.prompt);

    const rate = await checkDemoRateLimit(db, clientHash);
    const out = await callUpstream(params);
    const latencyMs = Date.now() - started;

    await logRequest(db, {
      id: genId,
      userId: null,
      keyId: null,
      source: "demo",
      clientHash,
      status: 200,
      promptTokens: promptTokensRef.value,
      completionTokens: out.completionTokens,
      latencyMs,
      // Demo prompts are not stored.
      promptPreview: null,
    });

    const remaining = Math.max(0, rate.remaining);
    const payload: DemoResponse = {
      text: out.continuation,
      prompt_tokens: promptTokensRef.value,
      completion_tokens: out.completionTokens,
      finish_reason: out.finishReason,
      latency_ms: latencyMs,
      remaining,
    };
    return jsonOk(payload, {
      headers: {
        ...rateLimitHeaders(rate.limit, remaining, rate.resetSeconds),
        "x-demo-remaining": String(remaining),
      },
    });
  } catch (err) {
    const apiErr = toApiError(err);
    if (db) {
      await logRequest(db, {
        id: genId,
        userId: null,
        keyId: null,
        source: "demo",
        clientHash,
        status: apiErr.status,
        errorCode: apiErr.code,
        promptTokens: promptTokensRef.value,
        latencyMs: Date.now() - started,
        promptPreview: null,
      });
    }
    return jsonError(apiErr, genId);
  }
}
