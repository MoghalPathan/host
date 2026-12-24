// HTTP primitives shared by every route: JSON envelopes, CORS, body caps and ApiError mapping.
// Keeping the error shape here is what makes /v1 and dashboard errors consistent.

// HTTP helpers shared by all API routes: a single error shape, request ids, body parsing.

import { NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import type { ApiErrorBody } from "./dto";
import { isJsonMediaType } from "./route-policy";

export type ApiErrorType =
  | "invalid_request_error"
  | "authentication_error"
  | "rate_limit_error"
  | "upstream_error"
  | "api_error";

export class ApiError extends Error {
  readonly status: number;
  readonly type: ApiErrorType;
  readonly code: string;
  readonly param?: string;
  readonly headers: Record<string, string>;

  constructor(
    status: number,
    type: ApiErrorType,
    code: string,
    message: string,
    opts: { param?: string; headers?: Record<string, string> } = {},
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.type = type;
    this.code = code;
    this.param = opts.param;
    this.headers = opts.headers ?? {};
  }
}

export function newId(prefix: string): string {
  return `${prefix}_${randomBytes(12).toString("hex")}`;
}

export function jsonOk<T>(data: T, init: { status?: number; headers?: Record<string, string> } = {}): NextResponse {
  return NextResponse.json(data, {
    status: init.status ?? 200,
    headers: { "Cache-Control": "no-store", ...(init.headers ?? {}) },
  });
}

export function errorBody(err: ApiError): ApiErrorBody {
  return {
    error: {
      message: err.message,
      type: err.type,
      code: err.code,
      ...(err.param ? { param: err.param } : {}),
    },
  };
}

export function jsonError(
  err: ApiError,
  requestId?: string,
  extraHeaders: Record<string, string> = {},
): NextResponse {
  const headers: Record<string, string> = { "Cache-Control": "no-store", ...err.headers, ...extraHeaders };
  if (requestId) headers["x-request-id"] = requestId;
  return NextResponse.json(errorBody(err), { status: err.status, headers });
}

export function toApiError(err: unknown): ApiError {
  if (err instanceof ApiError) return err;
  console.error("[api] unexpected error:", err);
  return new ApiError(500, "api_error", "internal_error", "Something went wrong on our side. Try again in a moment.");
}

/** Parses a JSON body, enforcing a size cap and JSON Content-Type. Throws ApiError on failure. */
export async function readJsonBody(req: Request, maxBytes = 32_768, opts: { allowEmpty?: boolean } = {}): Promise<unknown> {
  const rawDeclared = req.headers.get("content-length");
  const declared = Number(rawDeclared ?? "0");
  if (Number.isFinite(declared) && declared > maxBytes) {
    throw new ApiError(413, "invalid_request_error", "payload_too_large", `Request body must be smaller than ${maxBytes} bytes.`);
  }
  let text: string;
  try {
    text = await req.text();
  } catch {
    throw new ApiError(400, "invalid_request_error", "invalid_json", "Could not read the request body.");
  }
  if (Buffer.byteLength(text, "utf8") > maxBytes) {
    throw new ApiError(413, "invalid_request_error", "payload_too_large", `Request body must be smaller than ${maxBytes} bytes.`);
  }
  if (text.trim().length === 0) {
    if (opts.allowEmpty) return {};
    throw new ApiError(
      400,
      "invalid_request_error",
      "invalid_json",
      "Request body is empty. Send a JSON object with the header Content-Type: application/json.",
    );
  }
  if (!isJsonMediaType(req.headers.get("content-type"))) {
    throw new ApiError(
      415,
      "invalid_request_error",
      "unsupported_media_type",
      "Send the request body with Content-Type: application/json.",
    );
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new ApiError(400, "invalid_request_error", "invalid_json", "Request body must be valid JSON.");
  }
}

export function rateLimitHeaders(limit: number, remaining: number, resetSeconds: number): Record<string, string> {
  return {
    "x-ratelimit-limit-requests": String(limit),
    "x-ratelimit-remaining-requests": String(Math.max(0, remaining)),
    "x-ratelimit-reset-requests": String(Math.max(1, Math.ceil(resetSeconds))),
  };
}

/** Standard CORS headers for the public `/v1` API (browser + server callers). */
export const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, HEAD, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type",
  "Access-Control-Max-Age": "86400",
};

export function corsPreflight(): NextResponse {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

/** Best-effort client IP from proxy headers (Vercel / generic proxies). */
export function clientIp(req: Request): string {
  const xff = req.headers.get("x-forwarded-for");
  if (xff) return xff.split(",")[0].trim();
  return req.headers.get("x-real-ip")?.trim() || req.headers.get("cf-connecting-ip")?.trim() || "unknown";
}
