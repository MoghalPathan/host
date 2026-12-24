// Edge proxy tests: request ids, security headers, JSON 404/405, CORS preflight and body guards.

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { NextRequest } from "next/server";
import { config, proxy } from "../src/proxy";
import { CONTENT_SECURITY_POLICY, contentSecurityPolicy } from "../src/lib/security-headers";

const ORIGIN = "https://qriosera.test";

type NextRequestInit = NonNullable<ConstructorParameters<typeof NextRequest>[1]>;

function req(path: string, init: NextRequestInit & { ip?: string } = {}): NextRequest {
  const { ip, ...rest } = init;
  const headers = new Headers(rest.headers);
  if (ip) headers.set("x-forwarded-for", ip);
  return new NextRequest(`${ORIGIN}${path}`, { ...rest, headers });
}

function errorCode(res: Response): Promise<string> {
  return res.json().then((body) => (body as { error: { code: string } }).error.code);
}

describe("proxy passthrough headers", () => {
  it("adds a server-generated request id and security headers to pages and routes", () => {
    const res = proxy(req("/dashboard", { headers: { "x-request-id": "attacker-controlled" } }));
    assert.equal(res.headers.get("x-middleware-next"), "1");
    const id = res.headers.get("x-request-id");
    assert.match(id ?? "", /^req_[0-9a-f]{24}$/);
    assert.notEqual(id, "attacker-controlled");
    assert.equal(res.headers.get("x-content-type-options"), "nosniff");
    assert.equal(res.headers.get("x-frame-options"), "DENY");
    assert.equal(res.headers.get("referrer-policy"), "strict-origin-when-cross-origin");
    assert.match(res.headers.get("permissions-policy") ?? "", /camera=\(\)/);
    assert.equal(res.headers.get("cross-origin-opener-policy"), "same-origin");
    assert.equal(res.headers.get("strict-transport-security"), "max-age=31536000; includeSubDomains");
    assert.equal(res.headers.get("content-security-policy"), CONTENT_SECURITY_POLICY);

    const api = proxy(req("/api/status"));
    assert.equal(api.headers.get("content-security-policy"), CONTENT_SECURITY_POLICY);
    const notFound = proxy(req("/api/nope"));
    assert.equal(notFound.headers.get("content-security-policy"), CONTENT_SECURITY_POLICY);
  });

  it("ships a strict CSP built from explicit directives and keeps deploy/Caddyfile in sync", () => {
    const directives = CONTENT_SECURITY_POLICY.split("; ").map((part) => part.trim());
    assert.ok(directives.includes("default-src 'self'"));
    assert.ok(directives.includes("base-uri 'self'"));
    assert.ok(directives.includes("form-action 'self'"));
    assert.ok(directives.includes("frame-ancestors 'none'"));
    assert.ok(directives.includes("object-src 'none'"));
    assert.ok(directives.includes("script-src 'self' 'unsafe-inline'"));
    assert.ok(directives.includes("style-src 'self' 'unsafe-inline'"));
    assert.ok(directives.includes("img-src 'self' data: blob:"));
    assert.ok(directives.includes("font-src 'self'"));
    assert.ok(directives.includes("connect-src 'self'"));
    assert.ok(directives.includes("worker-src 'self' blob:"));
    assert.equal(CONTENT_SECURITY_POLICY.includes("unsafe-eval"), false);
    // Only development gets eval + websocket sources for React refresh and HMR.
    assert.match(contentSecurityPolicy(true), /script-src 'self' 'unsafe-inline' 'unsafe-eval'/);
    assert.match(contentSecurityPolicy(true), /connect-src 'self' ws: wss:/);

    const caddyfile = fs.readFileSync(path.join(process.cwd(), "deploy", "Caddyfile"), "utf8");
    const expectedLine = `Content-Security-Policy "${CONTENT_SECURITY_POLICY}"`;
    assert.ok(
      caddyfile.split(/\r?\n/).some((line) => line.trim() === expectedLine),
      "deploy/Caddyfile must carry the same Content-Security-Policy header",
    );
  });

  it("forwards the id on the internal request and only sets HSTS for HTTPS", () => {
    const https = proxy(req("/api/status"));
    assert.equal(https.headers.get("x-middleware-next"), "1");
    const requestId = https.headers.get("x-request-id");
    assert.ok(requestId);
    assert.match(https.headers.get("x-middleware-override-headers") ?? "", /x-request-id/);
    assert.equal(https.headers.get("x-middleware-request-x-request-id"), requestId);

    const plain = proxy(new NextRequest("http://qriosera.test/api/status"));
    assert.equal(plain.headers.get("strict-transport-security"), null);

    const behindTls = proxy(new NextRequest("http://127.0.0.1:3000/api/status", { headers: { "x-forwarded-proto": "https" } }));
    assert.equal(behindTls.headers.get("strict-transport-security"), "max-age=31536000; includeSubDomains");
  });

  it("lets known methods through, including HEAD for GET routes and trailing slashes", () => {
    assert.equal(proxy(req("/api/status", { method: "HEAD" })).headers.get("x-middleware-next"), "1");
    assert.equal(proxy(req("/api/health/")).headers.get("x-middleware-next"), "1");
    assert.equal(proxy(req("/v1/tokenize")).headers.get("x-middleware-next"), "1");
    assert.equal(proxy(req("/api/account", { method: "PATCH" })).headers.get("x-middleware-next"), "1");
    assert.equal(proxy(req("/api/keys/key_123/rotate", { method: "POST" })).headers.get("x-middleware-next"), "1");
    assert.equal(proxy(req("/api/account/2fa/setup", { method: "POST" })).headers.get("x-middleware-next"), "1");
    assert.equal(proxy(req("/api/account/2fa/recovery-codes", { method: "POST" })).headers.get("x-middleware-next"), "1");
    assert.equal(proxy(req("/api/account/sessions")).headers.get("x-middleware-next"), "1");
    assert.equal(proxy(req("/api/account/sessions/revoke-others", { method: "POST" })).headers.get("x-middleware-next"), "1");
    assert.equal(proxy(req("/api/account/sessions/ses_abc", { method: "DELETE" })).headers.get("x-middleware-next"), "1");
    assert.equal(proxy(req("/api/showcase/pub_1/report", { method: "POST" })).headers.get("x-middleware-next"), "1");
    assert.equal(proxy(req("/api/showcase/pub_1/moderate", { method: "POST" })).headers.get("x-middleware-next"), "1");
  });
});

describe("API 404 and 405 envelopes", () => {
  it("returns JSON 404 for unknown API paths without CORS", async () => {
    for (const path of ["/api", "/api/nope", "/api/health/extra"]) {
      const res = proxy(req(path));
      assert.equal(res.status, 404);
      assert.equal(await errorCode(res), "not_found");
      assert.match(res.headers.get("x-request-id") ?? "", /^req_/);
      assert.equal(res.headers.get("cache-control"), "no-store");
      assert.equal(res.headers.get("access-control-allow-origin"), null);
      assert.equal(res.headers.get("x-frame-options"), "DENY");
    }
  });

  it("returns JSON 404 with CORS for unknown /v1 paths and 204 for preflight", async () => {
    const res = proxy(req("/v1/generations/extra"));
    assert.equal(res.status, 404);
    assert.equal(await errorCode(res), "not_found");
    assert.equal(res.headers.get("access-control-allow-origin"), "*");

    const preflight = proxy(req("/v1/generations/extra", { method: "OPTIONS" }));
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get("access-control-allow-origin"), "*");
    assert.equal(preflight.headers.get("access-control-allow-headers"), "Authorization, Content-Type");
    assert.match(preflight.headers.get("x-request-id") ?? "", /^req_/);
    assert.ok(preflight.headers.get("x-content-type-options"));
  });

  it("answers preflight centrally for CORS routes", () => {
    for (const path of ["/v1/generations", "/v1/models", "/v1/openapi.json", "/api/repo", "/v1/tokenize"]) {
      const res = proxy(req(path, { method: "OPTIONS" }));
      assert.equal(res.status, 204, path);
      assert.equal(res.headers.get("access-control-allow-origin"), "*", path);
      assert.equal(res.headers.get("access-control-allow-methods"), "GET, HEAD, POST, OPTIONS", path);
    }
  });

  it("returns JSON 405 with Allow for unsupported methods", async () => {
    const cases: Array<[string, string, string, boolean]> = [
      ["GET", "/v1/generations", "POST, OPTIONS", true],
      ["DELETE", "/v1/models", "GET, HEAD, OPTIONS", true],
      ["POST", "/api/health", "GET, HEAD", false],
      ["PUT", "/api/account", "PATCH, DELETE", false],
      ["GET", "/api/keys/key_1", "DELETE", false],
      ["DELETE", "/api/keys/key_1/revoke", "POST", false],
      ["GET", "/api/showcase/pub_1", "DELETE", false],
      ["GET", "/api/showcase/pub_1/report", "POST", false],
      ["DELETE", "/api/showcase/pub_1/moderate", "POST", false],
      ["GET", "/api/account/2fa/setup", "POST", false],
      ["POST", "/api/account/sessions", "GET, HEAD", false],
      ["GET", "/api/account/sessions/revoke-others", "POST", false],
      ["GET", "/api/account/sessions/ses_abc", "DELETE", false],
      ["OPTIONS", "/api/keys", "GET, HEAD, POST", false],
    ];
    for (const [method, path, allow, cors] of cases) {
      const res = proxy(req(path, { method }));
      assert.equal(res.status, 405, `${method} ${path}`);
      assert.equal(await errorCode(res), "method_not_allowed");
      assert.equal(res.headers.get("allow"), allow, `${method} ${path}`);
      assert.equal(res.headers.get("access-control-allow-origin"), cors ? "*" : null, `${method} ${path}`);
      assert.match(res.headers.get("x-request-id") ?? "", /^req_/);
    }
  });
});

describe("body framing guards", () => {
  it("rejects non-JSON and oversized declared bodies with CORS on /v1", async () => {
    const wrongType = proxy(
      req("/v1/generations", {
        method: "POST",
        headers: { "content-type": "text/plain", "content-length": "2" },
      }),
    );
    assert.equal(wrongType.status, 415);
    assert.equal(await errorCode(wrongType), "unsupported_media_type");
    assert.equal(wrongType.headers.get("access-control-allow-origin"), "*");

    const huge = proxy(
      req("/v1/generations", {
        method: "POST",
        headers: { "content-type": "application/json", "content-length": "40000" },
      }),
    );
    assert.equal(huge.status, 413);
    assert.equal(await errorCode(huge), "payload_too_large");
    assert.equal(huge.headers.get("access-control-allow-origin"), "*");

    const chunked = proxy(
      req("/v1/generations", {
        method: "POST",
        headers: { "content-type": "application/json", "transfer-encoding": "chunked" },
      }),
    );
    assert.equal(chunked.status, 411);
    assert.equal(await errorCode(chunked), "length_required");

    const badLength = proxy(
      req("/api/account", {
        method: "PATCH",
        headers: { "content-type": "application/json", "content-length": "12x" },
      }),
    );
    assert.equal(badLength.status, 400);
    assert.equal(await errorCode(badLength), "invalid_content_length");
  });

  it("uses each route's own body cap", () => {
    const pass = (path: string, method: string, length: number) =>
      proxy(
        req(path, {
          method,
          headers: { "content-type": "application/json; charset=utf-8", "content-length": String(length) },
        }),
      );
    assert.equal(pass("/v1/tokenize", "POST", 65_536).headers.get("x-middleware-next"), "1");
    assert.equal(pass("/v1/tokenize", "POST", 65_537).status, 413);
    assert.equal(pass("/api/account", "PATCH", 8_192).headers.get("x-middleware-next"), "1");
    assert.equal(pass("/api/account", "DELETE", 8_193).status, 413);
    assert.equal(pass("/api/showcase", "POST", 16_384).headers.get("x-middleware-next"), "1");
    assert.equal(pass("/api/showcase", "POST", 16_385).status, 413);
    assert.equal(pass("/api/keys", "POST", 8_192).headers.get("x-middleware-next"), "1");
    assert.equal(pass("/api/keys", "POST", 8_193).status, 413);
    assert.equal(pass("/api/account/2fa/setup", "POST", 8_192).headers.get("x-middleware-next"), "1");
    assert.equal(pass("/api/account/2fa/setup", "POST", 8_193).status, 413);
    assert.equal(pass("/api/showcase/pub_1/report", "POST", 8_192).headers.get("x-middleware-next"), "1");
    assert.equal(pass("/api/showcase/pub_1/report", "POST", 8_193).status, 413);
    assert.equal(pass("/api/showcase/pub_1/moderate", "POST", 8_192).headers.get("x-middleware-next"), "1");
    assert.equal(pass("/api/showcase/pub_1/moderate", "POST", 8_193).status, 413);
    // `application/*+json` is accepted.
    assert.equal(
      proxy(
        req("/api/keys", {
          method: "POST",
          headers: { "content-type": "application/vnd.api+json", "content-length": "2" },
        }),
      ).headers.get("x-middleware-next"),
      "1",
    );
  });

  it("exports a matcher that excludes static assets", () => {
    assert.ok(Array.isArray(config.matcher));
    assert.match(String(config.matcher[0]), /_next\/static/);
    assert.match(String(config.matcher[0]), /favicon/);
  });
});
