import { getDb } from "@/lib/db";
import {
  ApiError,
  CORS_HEADERS,
  corsPreflight,
  jsonError,
  jsonOk,
  rateLimitHeaders,
  readJsonBody,
  toApiError,
} from "@/lib/http";
import { authenticateApiKey, extractBearerKey } from "@/lib/keys";
import { MODEL } from "@/lib/model-info";
import { checkTokenizeLimit } from "@/lib/rate-limit";
import { encode } from "@/lib/tokenizer";
import type { TokenizeResponse } from "@/lib/dto";

export const dynamic = "force-dynamic";

export function OPTIONS() {
  return corsPreflight();
}

/** Self-describing GET, handy when opening the endpoint in a browser. */
export async function GET() {
  return jsonOk(
    {
      endpoint: "POST /v1/tokenize",
      description:
        "Tokenize text with QrioSera-1's byte-level BPE tokenizer (vocab 8,000). Send Authorization: Bearer qs_live_... and a JSON body { \"text\": \"...\" }.",
      example: { text: "Once upon a time" },
    },
    { headers: CORS_HEADERS },
  );
}

/**
 * POST /v1/tokenize — shows exactly how QrioSera-1's byte-level BPE tokenizer splits text.
 * Tokenization is local (no GPU call) and does not count against generation quotas.
 */
export async function POST(req: Request) {
  try {
    const rawKey = extractBearerKey(req);
    const db = await getDb();
    const key = await authenticateApiKey(db, rawKey);
    if (!key) {
      throw new ApiError(401, "authentication_error", "invalid_api_key", "Invalid or revoked API key.", {
        headers: { "WWW-Authenticate": 'Bearer realm="qriosera", error="invalid_token"' },
      });
    }

    const body = await readJsonBody(req, 65_536);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      throw new ApiError(400, "invalid_request_error", "invalid_request", "Request body must be a JSON object with a `text` string.");
    }
    const text = (body as Record<string, unknown>).text;
    if (typeof text !== "string") {
      throw new ApiError(400, "invalid_request_error", "invalid_type", "text must be a string.", { param: "text" });
    }
    if (Array.from(text).length > 10_000) {
      throw new ApiError(400, "invalid_request_error", "invalid_value", "text must be 10,000 characters or fewer.", {
        param: "text",
      });
    }

    // Local tokenization has its own per-key budget and does not consume generation quota.
    const rate = await checkTokenizeLimit(db, key.id);
    const encoded = encode(text);
    const payload: TokenizeResponse = {
      object: "token_list",
      model: MODEL.id,
      count: encoded.ids.length,
      ids: encoded.ids,
      tokens: encoded.tokens,
    };
    return jsonOk(payload, {
      headers: { ...CORS_HEADERS, ...rateLimitHeaders(rate.limit, rate.remaining, rate.resetSeconds) },
    });
  } catch (err) {
    return jsonError(toApiError(err), undefined, CORS_HEADERS);
  }
}
