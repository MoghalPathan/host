// Gateway unit tests: parameter validation, upstream response normalization and error mapping.

import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import {
  API_LIMITS,
  DEMO_LIMITS,
  callUpstream,
  checkUpstreamHealth,
  parseGenerationParams,
  upstreamBaseUrl,
  type GenerationParams,
} from "../src/lib/gateway";
import { ApiError } from "../src/lib/http";
import { countTokens } from "../src/lib/tokenizer";

const realFetch = globalThis.fetch;

function stubFetch(handler: (url: string, init?: RequestInit) => Promise<Response> | Response) {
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

const params = (overrides: Partial<GenerationParams> = {}): GenerationParams => ({
  prompt: "Once upon a time",
  max_new_tokens: 20,
  temperature: 0.8,
  top_k: 40,
  ...overrides,
});

function rejectsWith(status: number, code: string) {
  return (err: unknown) => {
    assert.ok(err instanceof ApiError, `expected ApiError, got ${String(err)}`);
    assert.equal(err.status, status);
    assert.equal(err.code, code);
    return true;
  };
}

afterEach(() => {
  globalThis.fetch = realFetch;
  delete process.env.QRIOSERA_UPSTREAM_URL;
});

describe("parseGenerationParams", () => {
  it("applies API defaults when only the prompt is given", () => {
    assert.deepEqual(parseGenerationParams({ prompt: "Hello" }), {
      prompt: "Hello",
      max_new_tokens: 200,
      temperature: 0.8,
      top_k: 40,
    });
  });

  it("accepts explicit boundary values", () => {
    const out = parseGenerationParams({ prompt: "Hi", max_new_tokens: 300, temperature: 0.1, top_k: 1 });
    assert.equal(out.max_new_tokens, 300);
    assert.equal(out.temperature, 0.1);
    assert.equal(out.top_k, 1);
    const high = parseGenerationParams({ prompt: "Hi", max_new_tokens: 1, temperature: 1.5, top_k: 200 });
    assert.equal(high.temperature, 1.5);
    assert.equal(high.top_k, 200);
  });

  it("counts prompt length in Unicode code points, not UTF-16 units", () => {
    assert.equal(parseGenerationParams({ prompt: "😀".repeat(500) }).prompt.length, 1000);
    assert.throws(
      () => parseGenerationParams({ prompt: "😀".repeat(501) }),
      rejectsWith(400, "invalid_value"),
    );
    assert.throws(
      () => parseGenerationParams({ prompt: "a".repeat(501) }),
      (err: unknown) => err instanceof ApiError && err.param === "prompt",
    );
  });

  it("rejects missing, non-string and blank prompts", () => {
    assert.throws(() => parseGenerationParams({}), rejectsWith(400, "missing_required_parameter"));
    assert.throws(() => parseGenerationParams({ prompt: null }), rejectsWith(400, "missing_required_parameter"));
    assert.throws(() => parseGenerationParams({ prompt: 42 }), rejectsWith(400, "invalid_type"));
    assert.throws(() => parseGenerationParams({ prompt: "   \n\t" }), rejectsWith(400, "invalid_value"));
  });

  it("rejects non-object bodies", () => {
    assert.throws(() => parseGenerationParams(null), rejectsWith(400, "invalid_request"));
    assert.throws(() => parseGenerationParams([]), rejectsWith(400, "invalid_request"));
    assert.throws(() => parseGenerationParams("prompt"), rejectsWith(400, "invalid_request"));
  });

  it("validates max_new_tokens as an integer in range", () => {
    assert.throws(() => parseGenerationParams({ prompt: "x", max_new_tokens: "20" }), rejectsWith(400, "invalid_type"));
    assert.throws(() => parseGenerationParams({ prompt: "x", max_new_tokens: 2.5 }), rejectsWith(400, "invalid_type"));
    assert.throws(() => parseGenerationParams({ prompt: "x", max_new_tokens: 0 }), rejectsWith(400, "invalid_value"));
    assert.throws(() => parseGenerationParams({ prompt: "x", max_new_tokens: 301 }), rejectsWith(400, "invalid_value"));
  });

  it("validates temperature and top_k", () => {
    assert.throws(() => parseGenerationParams({ prompt: "x", temperature: 0.05 }), rejectsWith(400, "invalid_value"));
    assert.throws(() => parseGenerationParams({ prompt: "x", temperature: 2 }), rejectsWith(400, "invalid_value"));
    assert.throws(() => parseGenerationParams({ prompt: "x", temperature: Infinity }), rejectsWith(400, "invalid_type"));
    assert.throws(() => parseGenerationParams({ prompt: "x", top_k: 0 }), rejectsWith(400, "invalid_value"));
    assert.throws(() => parseGenerationParams({ prompt: "x", top_k: 201 }), rejectsWith(400, "invalid_value"));
    assert.throws(() => parseGenerationParams({ prompt: "x", top_k: 4.2 }), rejectsWith(400, "invalid_type"));
  });

  it("enforces the tighter demo limits when asked", () => {
    const out = parseGenerationParams({ prompt: "Once upon a time" }, DEMO_LIMITS);
    assert.equal(out.max_new_tokens, 64);
    assert.throws(() => parseGenerationParams({ prompt: "a".repeat(261) }, DEMO_LIMITS), rejectsWith(400, "invalid_value"));
    assert.throws(
      () => parseGenerationParams({ prompt: "x", max_new_tokens: 81 }, DEMO_LIMITS),
      rejectsWith(400, "invalid_value"),
    );
    assert.equal(API_LIMITS.maxNewTokens, 300);
  });
});

describe("upstreamBaseUrl", () => {
  it("uses QRIOSERA_UPSTREAM_URL without a trailing slash", () => {
    process.env.QRIOSERA_UPSTREAM_URL = "http://127.0.0.1:7860///";
    assert.equal(upstreamBaseUrl(), "http://127.0.0.1:7860");
  });

  it("falls back to the public hostname", () => {
    assert.equal(upstreamBaseUrl(), "https://qriosera.duckdns.org");
  });
});

describe("callUpstream", () => {
  it("slices the prompt off and reports upstream token counts", async () => {
    process.env.QRIOSERA_UPSTREAM_URL = "http://model.test";
    const p = params({ prompt: "Once upon a time", max_new_tokens: 10 });
    const full = "Once upon a time, a robot lived happily.";
    const calls = stubFetch(() => json({ text: full, tokens: 6 }));
    const out = await callUpstream(p);

    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, "http://model.test/generate");
    assert.deepEqual(JSON.parse(String(calls[0].init?.body)), p);
    assert.equal(out.continuation, ", a robot lived happily.");
    assert.equal(out.promptTokens, countTokens(p.prompt));
    assert.equal(out.completionTokens, 6);
    assert.equal(out.finishReason, "eos");
  });

  it("keeps the full text when the upstream does not echo the prompt", async () => {
    stubFetch(() => json({ text: "A fresh continuation", tokens: 4 }));
    const out = await callUpstream(params({ max_new_tokens: 10 }));
    assert.equal(out.continuation, "A fresh continuation");
  });

  it("reports finish_reason=length when the upstream used the whole budget", async () => {
    stubFetch(() => json({ text: "Once upon a time and then", tokens: 5 }));
    const out = await callUpstream(params({ max_new_tokens: 5 }));
    assert.equal(out.finishReason, "length");
    assert.equal(out.completionTokens, 5);
  });

  it("recounts completion tokens when upstream reports zero", async () => {
    const prompt = "Once upon a time";
    const continuation = " a small fox jumped.";
    stubFetch(() => json({ text: prompt + continuation, tokens: 0 }));
    const out = await callUpstream(params({ prompt }));
    assert.equal(out.completionTokens, countTokens(continuation));
    assert.ok(out.completionTokens > 0);
  });

  it("maps 422 from upstream to 502 upstream_rejected", async () => {
    stubFetch(() => json({ detail: "bad" }, 422));
    await assert.rejects(() => callUpstream(params()), rejectsWith(502, "upstream_rejected"));
  });

  it("maps upstream 429 and 503 to 503 upstream_busy", async () => {
    for (const status of [429, 503]) {
      stubFetch(() => new Response("busy", { status }));
      await assert.rejects(() => callUpstream(params()), rejectsWith(503, "upstream_busy"));
    }
  });

  it("maps other upstream errors to 502 upstream_error", async () => {
    stubFetch(() => new Response("boom", { status: 500 }));
    await assert.rejects(() => callUpstream(params()), rejectsWith(502, "upstream_error"));
  });

  it("rejects unreadable or misshapen upstream bodies with 502", async () => {
    stubFetch(() => new Response("not json", { status: 200 }));
    await assert.rejects(() => callUpstream(params()), rejectsWith(502, "invalid_upstream_response"));

    stubFetch(() => json({ text: "ok", tokens: "many" }));
    await assert.rejects(() => callUpstream(params()), rejectsWith(502, "invalid_upstream_response"));

    stubFetch(() => json({ tokens: 3 }));
    await assert.rejects(() => callUpstream(params()), rejectsWith(502, "invalid_upstream_response"));
  });

  it("retries a transport failure once and then returns 502 upstream_unreachable", async () => {
    const calls = stubFetch(() => {
      throw new TypeError("fetch failed");
    });
    await assert.rejects(() => callUpstream(params()), rejectsWith(502, "upstream_unreachable"));
    assert.equal(calls.length, 2);
  });

  it("recovers when the retry succeeds", async () => {
    let attempt = 0;
    const calls = stubFetch(() => {
      attempt += 1;
      if (attempt === 1) throw new TypeError("fetch failed");
      return json({ text: "Once upon a time again", tokens: 2 });
    });
    const out = await callUpstream(params());
    assert.equal(calls.length, 2);
    assert.equal(out.continuation, " again");
  });

  it("never retries a timeout and returns 504 upstream_timeout", async () => {
    const calls = stubFetch(() => {
      throw new DOMException("The operation was aborted due to timeout", "TimeoutError");
    });
    await assert.rejects(() => callUpstream(params()), rejectsWith(504, "upstream_timeout"));
    assert.equal(calls.length, 1);
  });
});

describe("checkUpstreamHealth", () => {
  it("reports ok and parameter count from the upstream /health", async () => {
    process.env.QRIOSERA_UPSTREAM_URL = "http://model.test";
    const calls = stubFetch(() => json({ status: "ok", parameters: 29_430_784 }));
    const health = await checkUpstreamHealth();
    assert.equal(calls[0].url, "http://model.test/health");
    assert.equal(health.ok, true);
    assert.equal(health.parameters, 29_430_784);
    assert.equal(typeof health.latencyMs, "number");
    assert.equal(health.error, undefined);
  });

  it("never throws on HTTP errors, non-ok payloads or network failures", async () => {
    stubFetch(() => new Response("down", { status: 500 }));
    const httpError = await checkUpstreamHealth();
    assert.equal(httpError.ok, false);
    assert.match(httpError.error ?? "", /HTTP 500/);

    stubFetch(() => json({ status: "loading" }));
    const notOk = await checkUpstreamHealth();
    assert.equal(notOk.ok, false);
    assert.match(notOk.error ?? "", /non-ok status/);

    stubFetch(() => json({ status: "ok" }, 200));
    const missingParams = await checkUpstreamHealth();
    assert.equal(missingParams.ok, true);
    assert.equal(missingParams.parameters, null);

    stubFetch(() => {
      throw new TypeError("fetch failed");
    });
    const offline = await checkUpstreamHealth();
    assert.equal(offline.ok, false);
    assert.equal(offline.latencyMs, null);
    assert.equal(offline.error, "could not reach upstream");

    stubFetch(() => {
      throw new DOMException("aborted", "TimeoutError");
    });
    const timedOut = await checkUpstreamHealth();
    assert.equal(timedOut.ok, false);
    assert.equal(timedOut.error, "health check timed out");
  });
});
