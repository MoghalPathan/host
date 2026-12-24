// Request edge (Next.js 16 `proxy` convention): request ids, security headers, CORS preflight
// and API method/path/body guards run before any route handler or page renders.
//
// Route handlers keep their own authentication and validation. The proxy only rejects requests
// that cannot possibly reach a handler successfully: unknown API paths (JSON 404), unsupported
// methods (JSON 405 with Allow), non-JSON bodies (415), oversized or chunked bodies (413/411).

import { NextResponse, type NextRequest } from "next/server";
import { ApiError, CORS_HEADERS, jsonError, type ApiErrorType } from "@/lib/http";
import { REQUEST_ID_HEADER, resolveRequestId } from "@/lib/request-id";
import {
  BODY_METHODS,
  allowedMethods,
  isApiPath,
  isJsonMediaType,
  isV1Path,
  matchApiRoute,
  normalizePath,
  type ApiRoutePolicy,
} from "@/lib/route-policy";
import { SECURITY_HEADERS, contentSecurityPolicy } from "@/lib/security-headers";

// Inlined at build time: `next dev` gets a relaxed CSP (eval + websocket) while production
// builds ship the strict policy that also appears in deploy/Caddyfile.
const DEVELOPMENT = process.env.NODE_ENV === "development";

function isHttps(req: NextRequest): boolean {
  const forwarded = req.headers.get("x-forwarded-proto");
  if (forwarded) return forwarded.split(",")[0].trim().toLowerCase() === "https";
  return req.nextUrl.protocol === "https:";
}

function securityHeaders(req: NextRequest): Record<string, string> {
  const base = DEVELOPMENT
    ? { ...SECURITY_HEADERS, "Content-Security-Policy": contentSecurityPolicy(true) }
    : SECURITY_HEADERS;
  return isHttps(req)
    ? { ...base, "Strict-Transport-Security": "max-age=31536000; includeSubDomains" }
    : { ...base };
}

interface EdgeProblem {
  status: number;
  code: string;
  message: string;
  headers?: Record<string, string>;
}

/** Validates body framing and Content-Type before Next buffers a body for the proxy. */
function checkBody(req: NextRequest, method: string, policy: ApiRoutePolicy): EdgeProblem | null {
  if (!BODY_METHODS.has(method) || policy.bodyMaxBytes === undefined) return null;
  const maxBytes = policy.bodyMaxBytes;

  const transferEncoding = req.headers.get("transfer-encoding");
  if (transferEncoding && transferEncoding.toLowerCase() !== "identity") {
    return {
      status: 411,
      code: "length_required",
      message: "Send a Content-Length header with JSON request bodies; chunked uploads are not supported.",
    };
  }

  const rawLength = req.headers.get("content-length");
  if (rawLength === null) return null;
  const trimmed = rawLength.trim();
  if (!/^\d+$/.test(trimmed) || !Number.isSafeInteger(Number(trimmed))) {
    return { status: 400, code: "invalid_content_length", message: "Content-Length must be a non-negative integer." };
  }
  const length = Number(trimmed);
  if (length > maxBytes) {
    return {
      status: 413,
      code: "payload_too_large",
      message: `Request body must be smaller than ${maxBytes} bytes.`,
    };
  }
  if (length > 0 && !isJsonMediaType(req.headers.get("content-type"))) {
    return {
      status: 415,
      code: "unsupported_media_type",
      message: "Send the request body with Content-Type: application/json.",
    };
  }
  return null;
}

function problemResponse(
  req: NextRequest,
  requestId: string,
  problem: EdgeProblem,
  security: Record<string, string>,
  cors: Record<string, string> | null,
): NextResponse {
  const err = new ApiError(problem.status, "invalid_request_error" as ApiErrorType, problem.code, problem.message);
  return jsonError(err, requestId, {
    ...(cors ?? {}),
    ...security,
    ...(problem.headers ?? {}),
  });
}

function applyEdgeHeaders(res: NextResponse, requestId: string, security: Record<string, string>): NextResponse {
  res.headers.set(REQUEST_ID_HEADER, requestId);
  for (const [name, value] of Object.entries(security)) res.headers.set(name, value);
  return res;
}

function preflight(requestId: string, security: Record<string, string>): NextResponse {
  return new NextResponse(null, {
    status: 204,
    headers: { ...CORS_HEADERS, ...security, [REQUEST_ID_HEADER]: requestId },
  });
}

export function proxy(req: NextRequest) {
  const pathname = normalizePath(req.nextUrl.pathname);
  const method = req.method.toUpperCase();
  // Always mint a server-side id; never trust arbitrary client-supplied header values.
  const requestId = resolveRequestId(null);
  const security = securityHeaders(req);

  const requestHeaders = new Headers(req.headers);
  requestHeaders.set(REQUEST_ID_HEADER, requestId);

  if (isApiPath(pathname)) {
    const v1 = isV1Path(pathname);
    const policy = matchApiRoute(pathname);
    const cors = policy?.cors || v1 ? CORS_HEADERS : null;

    if (!policy) {
      if (v1 && method === "OPTIONS") return preflight(requestId, security);
      return problemResponse(
        req,
        requestId,
        {
          status: 404,
          code: "not_found",
          message: `No API endpoint matches ${method} ${pathname}.`,
        },
        security,
        cors,
      );
    }

    if (method === "OPTIONS" && policy.cors) return preflight(requestId, security);

    const allowed = allowedMethods(policy);
    if (!allowed.includes(method)) {
      return problemResponse(
        req,
        requestId,
        {
          status: 405,
          code: "method_not_allowed",
          message: `${method} is not allowed for ${pathname}.`,
          headers: { Allow: allowed.join(", "), ...(policy.cors ? { "Access-Control-Allow-Methods": allowed.join(", ") } : {}) },
        },
        security,
        cors,
      );
    }

    const bodyProblem = checkBody(req, method, policy);
    if (bodyProblem) return problemResponse(req, requestId, bodyProblem, security, cors);

    const res = NextResponse.next({ request: { headers: requestHeaders } });
    return applyEdgeHeaders(res, requestId, security);
  }

  const res = NextResponse.next({ request: { headers: requestHeaders } });
  return applyEdgeHeaders(res, requestId, security);
}

export const config = {
  // Everything except Next's compiled assets and static files; API routes always pass through.
  matcher: [
    "/((?!_next/static|_next/image|favicon\\.ico|opengraph-image|twitter-image|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js|map|woff|woff2|ttf|otf)$).*)",
  ],
};
