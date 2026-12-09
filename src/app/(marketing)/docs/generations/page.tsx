// Reference for POST /v1/generations, including parameters, response and examples.

import type { Metadata } from "next";
import Link from "next/link";
import { CodeBlock } from "@/components/CodeBlock";
import { Callout, EndpointBadge, FieldTable, NextLinks, PageHead, ParamTable } from "@/components/docs/DocsBits";
import { LIMITS, MODEL } from "@/lib/model-info";
import { getBaseUrl } from "@/lib/site";
import { countTokens } from "@/lib/tokenizer";

export const metadata: Metadata = {
  title: "Generate text — API reference",
  description:
    "Reference for POST /v1/generations: parameters, response fields, finish reasons, headers and timeouts for QrioSera-1 text generation.",
};

const EXAMPLE_PROMPT = "One day, a little girl named Mia found a shiny red ball in the garden.";
const EXAMPLE_CONTINUATION = ' She was very happy. She showed the ball to her mom. Her mom said, "That\'s a pretty ball, Mia! Let\'s play with it."';

export default async function GenerationsPage() {
  const baseUrl = await getBaseUrl();
  const promptTokens = countTokens(EXAMPLE_PROMPT);
  const completionTokens = countTokens(EXAMPLE_CONTINUATION);

  const requestExample = `curl ${baseUrl}/v1/generations \\
  -H "Authorization: Bearer $QRIOSERA_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "prompt": "One day, a little girl named Mia found a shiny red ball in the garden.",
    "max_new_tokens": 90,
    "temperature": 0.8,
    "top_k": 40
  }'`;

  const responseExample = JSON.stringify(
    {
      id: "gen_7c1e0a9b2d4f6a81",
      object: "generation",
      model: MODEL.id,
      created: 1767225600,
      prompt: EXAMPLE_PROMPT,
      text: EXAMPLE_CONTINUATION,
      finish_reason: "eos",
      usage: {
        prompt_tokens: promptTokens,
        completion_tokens: completionTokens,
        total_tokens: promptTokens + completionTokens,
      },
      latency_ms: 2840,
    },
    null,
    2,
  );

  const requestBodyExample = `{
  "prompt": "One day, a little girl named Mia found a shiny red ball in the garden.",
  "max_new_tokens": 90,
  "temperature": 0.8,
  "top_k": 40
}`;

  const errorExample = `{
  "error": {
    "message": "max_new_tokens must be between 1 and 300 (got 500).",
    "type": "invalid_request_error",
    "code": "invalid_value",
    "param": "max_new_tokens"
  }
}`;

  return (
    <>
      <PageHead
        eyebrow="Documentation · API reference"
        title="Generate text"
        lead="Continue a story from a prompt. QrioSera-1 encodes your prompt with its byte-level BPE tokenizer, samples new tokens one at a time, and returns only the newly written continuation together with exact token usage."
      />

      <EndpointBadge method="POST" path="/v1/generations" />

      <p>
        <strong>Authentication:</strong> Bearer API key · <strong>Content-Type:</strong>{" "}
        <code>application/json</code> · <strong>Body limit:</strong> 32 KB
      </p>

      <h2 id="request">Request</h2>
      <CodeBlock code={requestExample} lang="bash" filename="Terminal" />
      <p>The JSON body accepts four parameters, all optional except the prompt:</p>

      <ParamTable
        rows={[
          {
            name: "prompt",
            type: "string",
            default: "required",
            description: (
              <>
                Opening text for the model to continue. Must contain at least one non-whitespace character and be{" "}
                <strong>{LIMITS.maxPromptChars} characters or fewer</strong> (Unicode code points). The prompt is sent
                back in the response, but it is not included in <code>text</code>.
              </>
            ),
          },
          {
            name: "max_new_tokens",
            type: "integer",
            default: String(LIMITS.defaultMaxNewTokens),
            description: (
              <>
                Maximum number of tokens to generate, from 1 to {LIMITS.maxNewTokens}. Generation stops earlier if the
                model emits its end-of-sequence token. On the CPU inference server, 60–120 tokens is a good range for
                interactive use; 300 can take well over 20 seconds.
              </>
            ),
          },
          {
            name: "temperature",
            type: "number",
            default: String(LIMITS.defaultTemperature),
            description: (
              <>
                Sampling temperature, from {LIMITS.minTemperature} to {LIMITS.maxTemperature}. Lower values make the
                output more predictable and repetitive; higher values make it more surprising. Defaults to{" "}
                {LIMITS.defaultTemperature}.
              </>
            ),
          },
          {
            name: "top_k",
            type: "integer",
            default: String(LIMITS.defaultTopK),
            description: (
              <>
                At each step, sample only from the {LIMITS.minTopK}–{LIMITS.maxTopK} most likely next tokens. Defaults to{" "}
                {LIMITS.defaultTopK}. A value of <code>1</code> is greedy decoding and always picks the single most
                likely token.
              </>
            ),
          },
        ]}
      />

      <CodeBlock code={requestBodyExample} lang="json" filename="Request body" />

      <Callout tone="info" title="Defaults and unknown fields">
        Omitted parameters fall back to the defaults above. Unknown fields are ignored. Wrong types (for example{" "}
        <code>&quot;max_new_tokens&quot;: &quot;90&quot;</code> as a string) return <code>400 invalid_type</code>.
      </Callout>

      <h2 id="response">Response</h2>
      <p>
        On success the endpoint returns HTTP <code>200</code> with <code>application/json</code>. Token counts below are
        computed with QrioSera-1’s tokenizer for the exact strings shown:
      </p>
      <CodeBlock code={responseExample} lang="json" filename="200 OK · application/json" />

      <FieldTable
        rows={[
          {
            name: "id",
            type: "string",
            description:
              "Unique id for this generation. When a request fails, the same value is returned in the x-request-id header.",
          },
          {
            name: "object",
            type: "string",
            description: (
              <>
                Always <code>generation</code>.
              </>
            ),
          },
          {
            name: "model",
            type: "string",
            description: (
              <>
                Always <code>qriosera-1</code>.
              </>
            ),
          },
          { name: "created", type: "integer", description: "Unix timestamp (seconds) when the response was produced." },
          {
            name: "prompt",
            type: "string",
            description: "The exact prompt string from your request.",
          },
          {
            name: "text",
            type: "string",
            description: (
              <>
                The newly generated continuation only. The prompt is not repeated. May begin with a space, may contain
                newlines, and is empty only if the model emits its end token immediately.
              </>
            ),
          },
          {
            name: "finish_reason",
            type: "string",
            description: (
              <>
                <code>length</code> when generation reached <code>max_new_tokens</code>; <code>eos</code> when the model
                emitted its end-of-sequence token first.
              </>
            ),
          },
          {
            name: "usage",
            type: "object",
            description: (
              <>
                <code>prompt_tokens</code>, <code>completion_tokens</code> and <code>total_tokens</code> (their sum).
                Completion tokens are counted by the model server as it generates, so they match the tokens actually
                sampled.
              </>
            ),
          },
          {
            name: "latency_ms",
            type: "integer",
            description:
              "Gateway round-trip time in milliseconds, including queueing behind other requests on the upstream lock.",
          },
        ]}
      />

      <h2 id="headers">Response headers</h2>
      <FieldTable
        rows={[
          {
            name: "x-ratelimit-limit-requests",
            type: "integer",
            description: "Requests allowed per minute for the API key that made this request (20 on the free beta).",
          },
          {
            name: "x-ratelimit-remaining-requests",
            type: "integer",
            description: "Requests remaining in the current window after this request. A 429 response reports 0.",
          },
          {
            name: "x-ratelimit-reset-requests",
            type: "integer",
            description: "Seconds until the oldest request leaves the sliding one-minute window.",
          },
          {
            name: "retry-after",
            type: "integer",
            description: "Sent on 429 responses only — seconds to wait before retrying.",
          },
          {
            name: "access-control-allow-origin",
            type: "string",
            description: (
              <>
                <code>*</code> — CORS is enabled for the <code>/v1</code> endpoints. Still keep your key server-side.
              </>
            ),
          },
          {
            name: "x-request-id",
            type: "string",
            description: "The generation id, included on every error response for correlation with your logs.",
          },
        ]}
      />

      <h2 id="finish-reasons">Finish reasons</h2>
      <ul>
        <li>
          <strong>
            <code>eos</code>
          </strong>{" "}
          — the model chose its end-of-sequence token (<code>&lt;eos&gt;</code>) at some step before{" "}
          <code>max_new_tokens</code>. The end token itself is stripped and not counted in{" "}
          <code>completion_tokens</code>. The story is complete.
        </li>
        <li>
          <strong>
            <code>length</code>
          </strong>{" "}
          — the model produced exactly <code>max_new_tokens</code> tokens without ending the story. The text may stop
          mid-sentence. Send the result back as a new prompt (within the 500-character limit) or raise{" "}
          <code>max_new_tokens</code>.
        </li>
      </ul>

      <h2 id="how-it-works">How generation works</h2>
      <ul>
        <li>
          Your prompt is encoded with QrioSera-1’s byte-level BPE tokenizer (8,000 tokens), the same tokenizer exposed
          by <Link href="/docs/tokenize">POST /v1/tokenize</Link>.
        </li>
        <li>
          At each step the model sees only the <strong>last {MODEL.context} tokens</strong> of the prompt plus what it
          has written so far. Longer prompts are allowed (up to {LIMITS.maxPromptChars} characters), but tokens older
          than that window are dropped from the model’s view while it writes.
        </li>
        <li>
          Logits are divided by <code>temperature</code>, restricted to the top <code>top_k</code> candidates, and one
          token is sampled from the resulting distribution. The loop ends at <code>&lt;eos&gt;</code> or{" "}
          <code>max_new_tokens</code>.
        </li>
        <li>
          The upstream inference server returns decoded prompt + continuation; the platform slices off your prompt and
          returns only the continuation.
        </li>
      </ul>

      <h2 id="errors">Errors</h2>
      <p>
        Failures use a single JSON shape. Validation errors name the offending field in <code>param</code> and{" "}
        <code>type</code> is <code>invalid_request_error</code>:
      </p>
      <CodeBlock code={errorExample} lang="json" filename="400 Bad Request" />
      <p>
        Rate-limited requests return <code>429 rate_limit_error</code> with <code>Retry-After</code>; inference-server
        problems return <code>502</code>, <code>503</code> or <code>504</code> with <code>type: &quot;upstream_error&quot;</code>.
        The complete list lives in <Link href="/docs/errors">Errors</Link>.
      </p>

      <Callout tone="warn" title="Allow generous timeouts">
        QrioSera-1 runs on a CPU server with a single generation lock, so requests are processed one at a time. A
        60-token story usually takes about 4–8 seconds; 300 tokens can exceed 25 seconds and queue behind other calls.
        Use a client timeout of at least 110 seconds, and start with <code>max_new_tokens</code> between 60 and 120 for
        anything interactive. The gateway aborts upstream calls after 100 seconds with <code>504 upstream_timeout</code>.
      </Callout>

      <NextLinks
        links={[
          {
            href: "/docs/tokenize",
            title: "Tokenize text",
            blurb: "See exactly how the model splits your prompt into tokens.",
          },
          {
            href: "/docs/rate-limits",
            title: "Rate limits",
            blurb: "Per-key and per-account limits, headers, and backoff guidance.",
          },
          {
            href: "/docs/errors",
            title: "Errors",
            blurb: "Every error code, what causes it, and whether to retry.",
          },
          {
            href: "/docs/examples",
            title: "Examples",
            blurb: "Ready-to-run Python and JavaScript clients with retries.",
          },
        ]}
      />
    </>
  );
}
