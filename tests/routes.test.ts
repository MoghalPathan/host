// Route-handler integration tests: health split, status degraded paths, /api/repo,
// and the /v1/generations pipeline against a mocked model server.

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, afterEach, before, describe, it } from "node:test";
import type { Client } from "@libsql/client";

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "qriosera-routes-"));
process.env.QRIOSERA_DATA_DIR = dataDir;
process.env.QRIOSERA_UPSTREAM_URL = "http://model.test";

import { GET as apiHealthGet } from "../src/app/api/health/route";
import { GET as rootHealthGet } from "../src/app/health/route";
import { GET as statusGet } from "../src/app/api/status/route";
import { GET as repoGet, OPTIONS as repoOptions } from "../src/app/api/repo/route";
import { POST as generatePost, OPTIONS as generateOptions } from "../src/app/v1/generations/route";
import { POST as tokenizePost } from "../src/app/v1/tokenize/route";
import { getDb } from "../src/lib/db";
import { createApiKey } from "../src/lib/keys";
import { countTokens } from "../src/lib/tokenizer";
import { LIMITS, MODEL } from "../src/lib/model-info";
import { seedUser } from "./helpers";

const realFetch = globalThis.fetch;
let db: Client;
let userId: string;

function stubFetch(handler: (url: string, init?: RequestInit) => Response | Promise<Response>) {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, init });
    return handler(url, init);
  }) as typeof fetch;
  return calls;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

async function newKey(overrides: { rateLimitRpm?: number } = {}): Promise<{ id: string; secret: string }> {
  const created = await createApiKey(db, userId, "Test key");
  if (overrides.rateLimitRpm !== undefined) {
    await db.execute({ sql: "UPDATE api_keys SET rate_limit_rpm = ? WHERE id = ?", args: [overrides.rateLimitRpm, created.key.id] });
  }
  return { id: created.key.id, secret: created.secret };
}

function generationRequest(body: unknown, secret?: string, extraHeaders: Record<string, string> = {}): Request {
  const headers: Record<string, string> = { "content-type": "application/json", ...extraHeaders };
  if (secret) headers.authorization = `Bearer ${secret}`;
  return new Request("https://qriosera.test/v1/generations", {
    method: "POST",
    headers,
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

function tokenizeRequest(body: unknown, secret?: string, extraHeaders: Record<string, string> = {}): Request {
  const headers: Record<string, string> = { "content-type": "application/json", ...extraHeaders };
  if (secret) headers.authorization = `Bearer ${secret}`;
  return new Request("https://qriosera.test/v1/tokenize", {
    method: "POST",
    headers,
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

async function logRow(id: string) {
  const res = await db.execute({ sql: "SELECT * FROM request_logs WHERE id = ?", args: [id] });
  if (res.rows.length === 0) return null;
  const out: Record<string, unknown> = {};
  res.columns.forEach((col, i) => {
    out[col] = res.rows[0][i];
  });
  return out as { status: number; error_code: string | null; source: string; user_id: string | null; prompt_preview: string | null };
}

before(async () => {
  db = await getDb();
  userId = await seedUser(db, "usr_routes", "routes@example.com");
});

after(async () => {
  try {
    db.close();
  } catch {
    // ignore
  }
  try {
    fs.rmSync(dataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  } catch {
    // best-effort temp cleanup
  }
});

afterEach(() => {
  globalThis.fetch = realFetch;
});

describe("platform liveness split", () => {
  it("GET /api/health is the platform probe", async () => {
    const res = apiHealthGet();
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("cache-control"), "no-store");
    const body = await res.json();
    assert.equal(body.ok, true);
    assert.equal(body.service, "qriosera-platform");
    assert.equal(typeof body.checked_at, "number");
    assert.equal(body.parameters, undefined);
  });

  it("the platform's own /health handler reports only platform facts", async () => {
    const res = await rootHealthGet();
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.status, "ok");
    assert.equal(body.service, "qriosera-platform");
    assert.equal(body.model, MODEL.id);
    assert.equal(body.parameters, undefined);
  });
});

describe("GET /api/status", () => {
  it("reports operational upstream, limits and aggregate stats", async () => {
    stubFetch((url) => {
      assert.equal(url, "http://model.test/health");
      return json({ status: "ok", parameters: MODEL.params });
    });
    const res = await statusGet();
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("cache-control"), "no-store");
    const body = await res.json();
    assert.equal(body.platform, "operational");
    assert.equal(body.upstream.status, "operational");
    assert.equal(body.upstream.parameters, MODEL.params);
    assert.equal(typeof body.upstream.latency_ms, "number");
    assert.equal(body.upstream.error, undefined);
    assert.deepEqual(body.model, { id: MODEL.id, name: MODEL.name });
    assert.deepEqual(body.limits, {
      requests_per_minute: LIMITS.requestsPerMinute,
      requests_per_day: LIMITS.requestsPerDay,
      max_new_tokens: LIMITS.maxNewTokens,
    });
    assert.deepEqual(Object.keys(body.stats).sort(), [
      "avg_latency_ms",
      "completion_tokens",
      "first_request_at",
      "requests_24h",
      "successful_generations",
      "total_requests",
    ]);
    assert.ok(!JSON.stringify(body).includes("example.com"));
  });

  it("degrades to upstream unreachable when the model server is down", async () => {
    stubFetch(() => {
      throw new TypeError("fetch failed");
    });
    const res = await statusGet();
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.platform, "operational");
    assert.equal(body.upstream.status, "unreachable");
    assert.equal(body.upstream.latency_ms, null);
    assert.equal(body.upstream.parameters, null);
    assert.equal(body.upstream.error, "could not reach upstream");
  });

  it("degrades to upstream degraded when /health returns an HTTP error", async () => {
    stubFetch(() => new Response("oops", { status: 500 }));
    const body = await (await statusGet()).json();
    assert.equal(body.platform, "operational");
    assert.equal(body.upstream.status, "degraded");
    assert.equal(body.upstream.error, "upstream returned HTTP 500");
  });
});

describe("GET /api/repo", () => {
  const repoPayload = {
    full_name: "MoghalPathan/QrioSera",
    description: "Story model",
    html_url: "https://github.com/MoghalPathan/QrioSera",
    stargazers_count: 5,
    forks_count: 2,
    subscribers_count: 3,
    open_issues_count: 0,
    size: 1000,
    language: "Python",
    license: { spdx_id: "Apache-2.0" },
    default_branch: "main",
    pushed_at: "2026-12-21T10:00:00Z",
    updated_at: "2026-12-21T10:00:00Z",
    archived: false,
  };
  const commitsPayload = [
    {
      sha: "abcdef1234567890",
      html_url: "https://github.com/MoghalPathan/QrioSera/commit/abcdef1234567890",
      commit: { message: "Train model\n\ndetails", author: { name: "NAVED", date: "2026-12-21T09:00:00Z" } },
      author: { login: "MoghalPathan", avatar_url: null },
    },
  ];
  const entriesPayload = [
    { name: "README.md", type: "file", size: 20 },
    { name: "training", type: "dir", size: 0 },
  ];

  it("returns the cached repository snapshot with CORS headers", async () => {
    const calls = stubFetch((url) => {
      if (url.endsWith("/commits?per_page=10")) return json(commitsPayload);
      if (url.endsWith("/contents")) return json(entriesPayload);
      return json(repoPayload);
    });
    const res = await repoGet();
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("access-control-allow-origin"), "*");
    assert.equal(res.headers.get("cache-control"), "public, s-maxage=600, stale-while-revalidate=1800");
    const body = await res.json();
    assert.equal(calls.length, 3);
    assert.equal(body.object, "repository");
    assert.equal(body.repo, "MoghalPathan/QrioSera");
    assert.equal(body.live, true);
    assert.equal(typeof body.fetched_at, "number");
    assert.equal(body.overview.fullName, "MoghalPathan/QrioSera");
    assert.equal(body.overview.stars, 5);
    assert.deepEqual(body.commits, [
      {
        sha: "abcdef1234567890",
        short_sha: "abcdef1",
        title: "Train model",
        author: "MoghalPathan",
        date: "2026-12-21T09:00:00Z",
        url: "https://github.com/MoghalPathan/QrioSera/commit/abcdef1234567890",
      },
    ]);
    assert.deepEqual(body.entries, [
      { name: "training", type: "dir", size: 0 },
      { name: "README.md", type: "file", size: 20 },
    ]);
  });

  it("returns live:false and empty collections when GitHub rate-limits or fails", async () => {
    stubFetch(() => json({ message: "API rate limit exceeded" }, 403));
    const limited = await (await repoGet()).json();
    assert.equal(limited.live, false);
    assert.equal(limited.overview, null);
    assert.deepEqual(limited.commits, []);
    assert.deepEqual(limited.entries, []);
    assert.equal(limited.repo, "MoghalPathan/QrioSera");

    stubFetch(() => {
      throw new TypeError("fetch failed");
    });
    const offline = await (await repoGet()).json();
    assert.equal(offline.live, false);
    assert.equal(offline.overview, null);
  });

  it("answers OPTIONS with a 204 preflight", () => {
    const res = repoOptions();
    assert.equal(res.status, 204);
    assert.equal(res.headers.get("access-control-allow-methods"), "GET, HEAD, POST, OPTIONS");
  });
});

describe("POST /v1/generations", () => {
  it("answers OPTIONS with a 204 preflight", () => {
    const res = generateOptions();
    assert.equal(res.status, 204);
    assert.equal(res.headers.get("access-control-allow-origin"), "*");
  });

  it("returns 401 for missing and invalid keys without touching the upstream", async () => {
    const calls = stubFetch(() => json({ text: "unused", tokens: 1 }));

    const missing = await generatePost(generationRequest({ prompt: "Once upon a time" }));
    assert.equal(missing.status, 401);
    assert.equal(missing.headers.get("www-authenticate"), 'Bearer realm="qriosera"');
    assert.equal(missing.headers.get("access-control-allow-origin"), "*");
    assert.ok(missing.headers.get("x-request-id")?.startsWith("gen_"));
    const missingBody = await missing.json();
    assert.equal(missingBody.error.type, "authentication_error");
    assert.equal(missingBody.error.code, "missing_api_key");

    const invalid = await generatePost(generationRequest({ prompt: "Once upon a time" }, "qs_live_" + "z".repeat(32)));
    assert.equal(invalid.status, 401);
    assert.equal((await invalid.json()).error.code, "invalid_api_key");
    assert.equal(calls.length, 0);
  });

  it("returns the continuation, usage and rate-limit headers on success and logs the request", async () => {
    const key = await newKey();
    const prompt = "Once upon a time";
    const calls = stubFetch((url, init) => {
      assert.equal(url, "http://model.test/generate");
      const sent = JSON.parse(String(init?.body));
      assert.equal(sent.prompt, prompt);
      return json({ text: `${prompt}, a little robot woke up.`, tokens: 6 });
    });

    const res = await generatePost(generationRequest({ prompt }, key.secret));
    assert.equal(res.status, 200);
    assert.equal(calls.length, 1);
    assert.equal(res.headers.get("access-control-allow-origin"), "*");
    assert.equal(res.headers.get("x-ratelimit-limit-requests"), String(LIMITS.requestsPerMinute));
    assert.equal(res.headers.get("x-ratelimit-remaining-requests"), String(LIMITS.requestsPerMinute - 1));
    assert.ok(Number(res.headers.get("x-ratelimit-reset-requests")) >= 1);

    const body = await res.json();
    assert.equal(res.headers.get("x-request-id"), body.id);
    assert.match(body.id, /^gen_[0-9a-f]{24}$/);
    assert.equal(body.object, "generation");
    assert.equal(body.model, MODEL.id);
    assert.equal(typeof body.created, "number");
    assert.equal(body.prompt, prompt);
    assert.equal(body.text, ", a little robot woke up.");
    assert.equal(body.finish_reason, "eos");
    assert.equal(body.usage.prompt_tokens, countTokens(prompt));
    assert.equal(body.usage.completion_tokens, 6);
    assert.equal(body.usage.total_tokens, body.usage.prompt_tokens + 6);
    assert.equal(typeof body.latency_ms, "number");

    const row = await logRow(body.id);
    assert.equal(row?.status, 200);
    assert.equal(row?.source, "api");
    assert.equal(row?.user_id, userId);
    assert.equal(row?.prompt_preview, prompt);
    assert.equal(row?.error_code, null);
  });

  it("applies defaults and ignores unknown parameters", async () => {
    const key = await newKey();
    let sent: Record<string, unknown> = {};
    stubFetch((_url, init) => {
      sent = JSON.parse(String(init?.body));
      return json({ text: "Once upon a time in a land.", tokens: 3 });
    });
    const res = await generatePost(generationRequest({ prompt: "Once upon a time", extra: true }, key.secret));
    assert.equal(res.status, 200);
    assert.deepEqual(sent, {
      prompt: "Once upon a time",
      max_new_tokens: LIMITS.defaultMaxNewTokens,
      temperature: LIMITS.defaultTemperature,
      top_k: LIMITS.defaultTopK,
    });
  });

  it("rejects malformed JSON, wrong content types, oversized bodies and invalid parameters with logged 4xx rows", async () => {
    const key = await newKey();
    const calls = stubFetch(() => json({ text: "unused", tokens: 1 }));

    const wrongType = await generatePost(
      generationRequest({ prompt: "Once upon a time" }, key.secret, { "content-type": "text/plain" }),
    );
    assert.equal(wrongType.status, 415);
    const wrongTypeBody = await wrongType.json();
    assert.equal(wrongTypeBody.error.code, "unsupported_media_type");
    const wrongTypeLog = await logRow(wrongType.headers.get("x-request-id") ?? "");
    assert.equal(wrongTypeLog?.status, 415);
    assert.equal(wrongTypeLog?.error_code, "unsupported_media_type");

    const malformed = await generatePost(generationRequest("{not json", key.secret));
    assert.equal(malformed.status, 400);
    const malformedBody = await malformed.json();
    assert.equal(malformedBody.error.code, "invalid_json");
    assert.equal((await logRow(malformed.headers.get("x-request-id") ?? ""))?.status, 400);

    const oversized = await generatePost(generationRequest({ prompt: "a".repeat(40_000) }, key.secret));
    assert.equal(oversized.status, 413);
    assert.equal((await oversized.json()).error.code, "payload_too_large");
    assert.equal((await logRow(oversized.headers.get("x-request-id") ?? ""))?.status, 413);

    const invalid = await generatePost(generationRequest({ prompt: "Once upon a time", max_new_tokens: 999 }, key.secret));
    assert.equal(invalid.status, 400);
    const invalidBody = await invalid.json();
    assert.equal(invalidBody.error.type, "invalid_request_error");
    assert.equal(invalidBody.error.code, "invalid_value");
    assert.equal(invalidBody.error.param, "max_new_tokens");
    const logged = await logRow(invalid.headers.get("x-request-id") ?? "");
    assert.equal(logged?.status, 400);
    assert.equal(logged?.error_code, "invalid_value");

    const missingPrompt = await generatePost(generationRequest({}, key.secret));
    assert.equal(missingPrompt.status, 400);
    assert.equal((await missingPrompt.json()).error.code, "missing_required_parameter");

    assert.equal(calls.length, 0, "validation errors must not call the model server");
  });

  it("maps model-server failures to 502/503/504 and logs each one", async () => {
    const key = await newKey();
    const prompt = "Once upon a time";

    stubFetch(() => {
      throw new TypeError("fetch failed");
    });
    const unreachable = await generatePost(generationRequest({ prompt }, key.secret));
    assert.equal(unreachable.status, 502);
    const unreachableBody = await unreachable.json();
    assert.equal(unreachableBody.error.type, "upstream_error");
    assert.equal(unreachableBody.error.code, "upstream_unreachable");
    assert.equal(unreachable.headers.get("access-control-allow-origin"), "*");
    const r502 = await logRow(unreachable.headers.get("x-request-id") ?? "");
    assert.equal(r502?.status, 502);
    assert.equal(r502?.error_code, "upstream_unreachable");

    stubFetch(() => new Response("busy", { status: 503 }));
    const busy = await generatePost(generationRequest({ prompt }, key.secret));
    assert.equal(busy.status, 503);
    assert.equal((await busy.json()).error.code, "upstream_busy");
    const r503 = await logRow(busy.headers.get("x-request-id") ?? "");
    assert.equal(r503?.status, 503);
    assert.equal(r503?.error_code, "upstream_busy");

    stubFetch(() => {
      throw new DOMException("The operation was aborted due to timeout", "TimeoutError");
    });
    const timedOut = await generatePost(generationRequest({ prompt }, key.secret));
    assert.equal(timedOut.status, 504);
    assert.equal((await timedOut.json()).error.code, "upstream_timeout");
    const r504 = await logRow(timedOut.headers.get("x-request-id") ?? "");
    assert.equal(r504?.status, 504);
    assert.equal(r504?.error_code, "upstream_timeout");
  });

  it("enforces the per-key minute limit and excludes 429 rows from the window", async () => {
    const key = await newKey({ rateLimitRpm: 1 });
    stubFetch(() => json({ text: "Once upon a time again.", tokens: 2 }));

    const first = await generatePost(generationRequest({ prompt: "Once upon a time" }, key.secret));
    assert.equal(first.status, 200);

    const second = await generatePost(generationRequest({ prompt: "Once upon a time" }, key.secret));
    assert.equal(second.status, 429);
    const body = await second.json();
    assert.equal(body.error.type, "rate_limit_error");
    assert.equal(body.error.code, "rate_limit_exceeded");
    assert.equal(second.headers.get("x-ratelimit-limit-requests"), "1");
    assert.equal(second.headers.get("x-ratelimit-remaining-requests"), "0");
    assert.ok(Number(second.headers.get("retry-after")) >= 1);
    const row = await logRow(second.headers.get("x-request-id") ?? "");
    assert.equal(row?.status, 429);
    assert.equal(row?.error_code, "rate_limit_exceeded");

    // The 429 row must not extend the window, so another attempt is still 429 for the same reason.
    const third = await generatePost(generationRequest({ prompt: "Once upon a time" }, key.secret));
    assert.equal(third.status, 429);
    assert.equal((await third.json()).error.code, "rate_limit_exceeded");
  });
});

describe("POST /v1/tokenize", () => {
  it("returns token ids with its own rate-limit headers and CORS", async () => {
    const key = await newKey();
    const res = await tokenizePost(tokenizeRequest({ text: "Once upon a time" }, key.secret));
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("access-control-allow-origin"), "*");
    assert.equal(res.headers.get("x-ratelimit-limit-requests"), String(LIMITS.tokenizePerMinute));
    assert.equal(res.headers.get("x-ratelimit-remaining-requests"), String(LIMITS.tokenizePerMinute - 1));
    const body = await res.json();
    assert.equal(body.object, "token_list");
    assert.equal(body.count, body.ids.length);
    assert.equal(body.count, countTokens("Once upon a time"));
  });

  it("validates body framing and auth", async () => {
    const key = await newKey();
    const missingAuth = await tokenizePost(tokenizeRequest({ text: "Hello" }));
    assert.equal(missingAuth.status, 401);

    const nonJson = await tokenizePost(tokenizeRequest({ text: "Hello" }, key.secret, { "content-type": "text/plain" }));
    assert.equal(nonJson.status, 415);
    assert.equal((await nonJson.json()).error.code, "unsupported_media_type");
    assert.equal(nonJson.headers.get("access-control-allow-origin"), "*");

    const badType = await tokenizePost(tokenizeRequest({ text: 42 }, key.secret));
    assert.equal(badType.status, 400);
    assert.equal((await badType.json()).error.code, "invalid_type");
  });

  it("enforces a per-key tokenize budget without consuming generation quota", async () => {
    const key = await newKey();
    const bucket = `key_tokenize_rpm:${key.id}`;
    const now = Date.now();
    const statements = Array.from({ length: LIMITS.tokenizePerMinute }, (_, i) => ({
      sql: "INSERT INTO rate_limit_events (bucket, event_id, created_at, expires_at) VALUES (?, ?, ?, ?)",
      args: [bucket, `tok_${i}`, now, now + 60_000],
    }));
    for (let i = 0; i < statements.length; i += 500) {
      await db.batch(statements.slice(i, i + 500), "write");
    }

    const limited = await tokenizePost(tokenizeRequest({ text: "Once upon a time" }, key.secret));
    assert.equal(limited.status, 429);
    assert.equal(limited.headers.get("access-control-allow-origin"), "*");
    assert.equal(limited.headers.get("x-ratelimit-limit-requests"), String(LIMITS.tokenizePerMinute));
    assert.equal(limited.headers.get("x-ratelimit-remaining-requests"), "0");
    assert.ok(Number(limited.headers.get("retry-after")) >= 1);
    const body = await limited.json();
    assert.equal(body.error.type, "rate_limit_error");
    assert.equal(body.error.code, "rate_limit_exceeded");

    // The same key can still generate: tokenize has its own bucket and never touches user_day.
    stubFetch(() => json({ text: "Once upon a time, again.", tokens: 2 }));
    const generated = await generatePost(generationRequest({ prompt: "Once upon a time" }, key.secret));
    assert.equal(generated.status, 200);
    assert.equal(generated.headers.get("x-ratelimit-limit-requests"), String(LIMITS.requestsPerMinute));
  });
});
