// Model gateway: validate user parameters, call the upstream server, and normalize its response.
// Transport failures are retried once; timeouts are never retried. See docs/gateway.md.

// The model gateway: parameter validation, the call to the QrioSera-1 inference server,
// and translation between the upstream `{ text, tokens }` shape and our API's
// `{ text: <continuation>, usage: { ... } }` shape.

import { LIMITS, MODEL } from "./model-info";
import { countTokens } from "./tokenizer";
import { ApiError } from "./http";

export interface GenerationParams {
  prompt: string;
  max_new_tokens: number;
  temperature: number;
  top_k: number;
}

export interface ParamLimits {
  maxPromptChars: number;
  maxNewTokens: number;
  defaultMaxNewTokens: number;
}

export const API_LIMITS: ParamLimits = {
  maxPromptChars: LIMITS.maxPromptChars,
  maxNewTokens: LIMITS.maxNewTokens,
  defaultMaxNewTokens: LIMITS.defaultMaxNewTokens,
};

export const DEMO_LIMITS: ParamLimits = {
  maxPromptChars: LIMITS.demo.maxPromptChars,
  maxNewTokens: LIMITS.demo.maxNewTokens,
  defaultMaxNewTokens: LIMITS.demo.defaultNewTokens,
};

function badValue(param: string, message: string): ApiError {
  return new ApiError(400, "invalid_request_error", "invalid_value", message, { param });
}

function readNumber(
  raw: Record<string, unknown>,
  param: "max_new_tokens" | "temperature" | "top_k",
  fallback: number,
  min: number,
  max: number,
  integer: boolean,
): number {
  const value = raw[param];
  if (value === undefined) return fallback;
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new ApiError(400, "invalid_request_error", "invalid_type", `${param} must be a number.`, { param });
  }
  if (integer && !Number.isInteger(value)) {
    throw new ApiError(400, "invalid_request_error", "invalid_type", `${param} must be an integer.`, { param });
  }
  if (value < min || value > max) {
    throw badValue(param, `${param} must be between ${min} and ${max} (got ${value}).`);
  }
  return value;
}

/** Validates a generation request body. Throws a 400 ApiError naming the offending param. */
export function parseGenerationParams(body: unknown, limits: ParamLimits = API_LIMITS): GenerationParams {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new ApiError(400, "invalid_request_error", "invalid_request", "Request body must be a JSON object.");
  }
  const raw = body as Record<string, unknown>;

  const promptValue = raw.prompt;
  if (promptValue === undefined || promptValue === null) {
    throw new ApiError(400, "invalid_request_error", "missing_required_parameter", "prompt is required.", {
      param: "prompt",
    });
  }
  if (typeof promptValue !== "string") {
    throw new ApiError(400, "invalid_request_error", "invalid_type", "prompt must be a string.", { param: "prompt" });
  }
  if (promptValue.trim().length === 0) {
    throw badValue("prompt", "prompt must contain at least one non-whitespace character.");
  }
  const promptChars = Array.from(promptValue).length;
  if (promptChars > limits.maxPromptChars) {
    throw badValue(
      "prompt",
      `prompt must be ${limits.maxPromptChars} characters or fewer (got ${promptChars}).`,
    );
  }

  const maxNewTokens = readNumber(raw, "max_new_tokens", limits.defaultMaxNewTokens, 1, limits.maxNewTokens, true);
  const temperature = readNumber(raw, "temperature", LIMITS.defaultTemperature, LIMITS.minTemperature, LIMITS.maxTemperature, false);
  const topK = readNumber(raw, "top_k", LIMITS.defaultTopK, LIMITS.minTopK, LIMITS.maxTopK, true);

  return {
    prompt: promptValue,
    max_new_tokens: maxNewTokens,
    temperature,
    top_k: topK,
  };
}

export interface UpstreamResult {
  /** Only the newly generated text. */
  continuation: string;
  promptTokens: number;
  completionTokens: number;
  finishReason: "eos" | "length";
}

export function upstreamBaseUrl(): string {
  return (process.env.QRIOSERA_UPSTREAM_URL || MODEL.upstreamUrl).replace(/\/+$/, "");
}

/**
 * Calls the upstream QrioSera FastAPI server (`POST /generate`).
 * Upstream returns the prompt + completion concatenated, so we slice off the prompt
 * to return a pure continuation, and derive finish_reason from the token count.
 */
export async function callUpstream(params: GenerationParams): Promise<UpstreamResult> {
  const url = `${upstreamBaseUrl()}/generate`;
  const deadline = Date.now() + LIMITS.requestTimeoutMs;
  let res: Response | null = null;
  let lastErr: unknown = null;

  // The generation call is non-mutating, so one quick retry is safe for transport failures
  // (DNS blips, dropped sockets) that happen before any response arrives. Both attempts share
  // a single requestTimeoutMs budget, and a timeout is never retried.
  for (let attempt = 0; attempt < 2 && res === null; attempt++) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) break;
    try {
      res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(params),
        signal: AbortSignal.timeout(remaining),
        cache: "no-store",
      });
    } catch (err) {
      lastErr = err;
      const name = (err as { name?: string } | null)?.name;
      if (name === "TimeoutError" || name === "AbortError") break;
      const left = deadline - Date.now();
      if (attempt === 0 && left > 1500) {
        await new Promise((resolve) => setTimeout(resolve, 300));
      } else {
        break;
      }
    }
  }

  if (!res) {
    const name = (lastErr as { name?: string } | null)?.name;
    if (name === "TimeoutError" || name === "AbortError" || Date.now() >= deadline) {
      throw new ApiError(
        504,
        "upstream_error",
        "upstream_timeout",
        `QrioSera-1 did not finish within ${Math.round(LIMITS.requestTimeoutMs / 1000)} seconds. Try a shorter max_new_tokens and retry.`,
      );
    }
    console.error("[gateway] upstream unreachable:", lastErr);
    throw new ApiError(
      502,
      "upstream_error",
      "upstream_unreachable",
      "Could not reach the QrioSera-1 inference server. Please retry in a moment.",
    );
  }

  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    console.error(`[gateway] upstream responded ${res.status}: ${detail.slice(0, 400)}`);
    if (res.status === 422) {
      throw new ApiError(
        502,
        "upstream_error",
        "upstream_rejected",
        "The inference server rejected the request parameters. Please check your inputs and try again.",
      );
    }
    if (res.status === 429 || res.status === 503) {
      throw new ApiError(
        503,
        "upstream_error",
        "upstream_busy",
        "The inference server is busy right now. Please retry in a few seconds.",
      );
    }
    throw new ApiError(502, "upstream_error", "upstream_error", "The inference server returned an error. Please retry in a moment.");
  }

  let data: unknown;
  try {
    data = await res.json();
  } catch {
    throw new ApiError(502, "upstream_error", "invalid_upstream_response", "The inference server returned an unreadable response.");
  }
  const obj = (data ?? {}) as { text?: unknown; tokens?: unknown };
  if (typeof obj.text !== "string" || typeof obj.tokens !== "number" || !Number.isFinite(obj.tokens)) {
    throw new ApiError(502, "upstream_error", "invalid_upstream_response", "The inference server returned an unexpected response shape.");
  }

  const fullText = obj.text;
  const continuation = fullText.startsWith(params.prompt) ? fullText.slice(params.prompt.length) : fullText;
  const reported = Math.max(0, Math.floor(obj.tokens));
  const counted = continuation.length > 0 ? countTokens(continuation) : 0;

  return {
    continuation,
    promptTokens: countTokens(params.prompt),
    // `tokens` from upstream is the exact number of decoded tokens (EOS stripped).
    completionTokens: reported > 0 ? reported : counted,
    finishReason: reported < params.max_new_tokens ? "eos" : "length",
  };
}

/** Calls `GET /health` on the upstream with a short timeout; never throws. */
export async function checkUpstreamHealth(): Promise<{
  ok: boolean;
  latencyMs: number | null;
  parameters: number | null;
  error?: string;
}> {
  const started = Date.now();
  try {
    const res = await fetch(`${upstreamBaseUrl()}/health`, {
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    const latencyMs = Date.now() - started;
    if (!res.ok) return { ok: false, latencyMs, parameters: null, error: `upstream returned HTTP ${res.status}` };
    const data = (await res.json()) as { status?: unknown; parameters?: unknown };
    const ok = data?.status === "ok";
    return {
      ok,
      latencyMs,
      parameters: typeof data?.parameters === "number" ? data.parameters : null,
      ...(ok ? {} : { error: "upstream reported a non-ok status" }),
    };
  } catch (err) {
    const name = (err as { name?: string } | null)?.name;
    return {
      ok: false,
      latencyMs: null,
      parameters: null,
      error: name === "TimeoutError" || name === "AbortError" ? "health check timed out" : "could not reach upstream",
    };
  }
}
