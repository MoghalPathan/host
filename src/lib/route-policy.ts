// Machine-readable policy for every `/api` and `/v1` route: allowed methods, CORS and body
// caps. Shared by the proxy (method/404/405 and size guards) and by tests, so the HTTP edge
// stays in lockstep with the route handlers it fronts.

export const DEFAULT_BODY_MAX_BYTES = 32_768;

export interface ApiRoutePolicy {
  id: string;
  pattern: RegExp;
  methods: readonly string[];
  /** Maximum JSON body size in bytes for methods that read a body. Undefined = no body expected. */
  bodyMaxBytes?: number;
  cors?: boolean;
}

export const API_ROUTE_POLICIES: readonly ApiRoutePolicy[] = [
  { id: "health", pattern: /^\/api\/health$/, methods: ["GET"] },
  { id: "status", pattern: /^\/api\/status$/, methods: ["GET"] },
  { id: "repo", pattern: /^\/api\/repo$/, methods: ["GET", "OPTIONS"], cors: true },
  { id: "auth_signup", pattern: /^\/api\/auth\/signup$/, methods: ["POST"], bodyMaxBytes: DEFAULT_BODY_MAX_BYTES },
  { id: "auth_login", pattern: /^\/api\/auth\/login$/, methods: ["POST"], bodyMaxBytes: DEFAULT_BODY_MAX_BYTES },
  { id: "auth_logout", pattern: /^\/api\/auth\/logout$/, methods: ["POST"] },
  { id: "auth_me", pattern: /^\/api\/auth\/me$/, methods: ["GET"] },
  { id: "account", pattern: /^\/api\/account$/, methods: ["PATCH", "DELETE"], bodyMaxBytes: 8_192 },
  { id: "account_2fa_setup", pattern: /^\/api\/account\/2fa\/setup$/, methods: ["POST"], bodyMaxBytes: 8_192 },
  { id: "account_2fa_confirm", pattern: /^\/api\/account\/2fa\/confirm$/, methods: ["POST"], bodyMaxBytes: 8_192 },
  { id: "account_2fa_disable", pattern: /^\/api\/account\/2fa\/disable$/, methods: ["POST"], bodyMaxBytes: 8_192 },
  { id: "account_2fa_recovery_codes", pattern: /^\/api\/account\/2fa\/recovery-codes$/, methods: ["POST"], bodyMaxBytes: 8_192 },
  { id: "account_sessions", pattern: /^\/api\/account\/sessions$/, methods: ["GET"] },
  { id: "account_sessions_revoke_others", pattern: /^\/api\/account\/sessions\/revoke-others$/, methods: ["POST"] },
  { id: "account_session_item", pattern: /^\/api\/account\/sessions\/[^/]+$/, methods: ["DELETE"] },
  { id: "keys", pattern: /^\/api\/keys$/, methods: ["GET", "POST"], bodyMaxBytes: 8_192 },
  { id: "keys_item", pattern: /^\/api\/keys\/[^/]+$/, methods: ["DELETE"] },
  { id: "keys_revoke", pattern: /^\/api\/keys\/[^/]+\/revoke$/, methods: ["POST"] },
  { id: "keys_rotate", pattern: /^\/api\/keys\/[^/]+\/rotate$/, methods: ["POST"] },
  { id: "playground", pattern: /^\/api\/playground$/, methods: ["POST"], bodyMaxBytes: DEFAULT_BODY_MAX_BYTES },
  { id: "demo", pattern: /^\/api\/demo$/, methods: ["POST"], bodyMaxBytes: DEFAULT_BODY_MAX_BYTES },
  { id: "showcase", pattern: /^\/api\/showcase$/, methods: ["GET", "POST"], bodyMaxBytes: 16_384 },
  { id: "showcase_report", pattern: /^\/api\/showcase\/[^/]+\/report$/, methods: ["POST"], bodyMaxBytes: 8_192 },
  { id: "showcase_moderate", pattern: /^\/api\/showcase\/[^/]+\/moderate$/, methods: ["POST"], bodyMaxBytes: 8_192 },
  { id: "showcase_item", pattern: /^\/api\/showcase\/[^/]+$/, methods: ["DELETE"] },
  { id: "usage", pattern: /^\/api\/usage$/, methods: ["GET"] },
  { id: "usage_export", pattern: /^\/api\/usage\/export$/, methods: ["GET"] },
  { id: "generations", pattern: /^\/v1\/generations$/, methods: ["POST", "OPTIONS"], bodyMaxBytes: DEFAULT_BODY_MAX_BYTES, cors: true },
  { id: "tokenize", pattern: /^\/v1\/tokenize$/, methods: ["GET", "POST", "OPTIONS"], bodyMaxBytes: 65_536, cors: true },
  { id: "models", pattern: /^\/v1\/models$/, methods: ["GET", "OPTIONS"], cors: true },
  { id: "openapi", pattern: /^\/v1\/openapi\.json$/, methods: ["GET", "OPTIONS"], cors: true },
];

/** Strips trailing slashes so `/api/health/` and `/api/health` share one policy. */
export function normalizePath(pathname: string): string {
  if (pathname.length > 1) return pathname.replace(/\/+$/, "") || "/";
  return pathname;
}

export function isApiPath(pathname: string): boolean {
  const path = normalizePath(pathname);
  return path === "/api" || path.startsWith("/api/") || path === "/v1" || path.startsWith("/v1/");
}

export function isV1Path(pathname: string): boolean {
  const path = normalizePath(pathname);
  return path === "/v1" || path.startsWith("/v1/");
}

export function matchApiRoute(pathname: string): ApiRoutePolicy | null {
  const path = normalizePath(pathname);
  for (const policy of API_ROUTE_POLICIES) {
    if (policy.pattern.test(path)) return policy;
  }
  return null;
}

/** Methods advertised in `Allow`: HEAD is implied by GET, matching Next's route handlers. */
export function allowedMethods(policy: ApiRoutePolicy): string[] {
  const methods: string[] = [];
  for (const method of policy.methods) {
    methods.push(method);
    if (method === "GET" && !policy.methods.includes("HEAD")) methods.push("HEAD");
  }
  return methods;
}

/** True for `application/json` and any `application/*+json` media type (parameters ignored). */
export function isJsonMediaType(value: string | null): boolean {
  if (!value) return false;
  const media = value.split(";")[0]?.trim().toLowerCase() ?? "";
  return media === "application/json" || (media.startsWith("application/") && media.endsWith("+json"));
}

export const BODY_METHODS: ReadonlySet<string> = new Set(["POST", "PUT", "PATCH", "DELETE"]);
