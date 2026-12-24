// Rate-limit reference: windows, headers, 429 bodies and counting rules.

import type { Metadata } from "next";
import Link from "next/link";
import { CodeBlock } from "@/components/CodeBlock";
import { Callout, NextLinks, PageHead } from "@/components/docs/DocsBits";
import { formatNumber } from "@/lib/format";
import { LIMITS } from "@/lib/model-info";
import { getBaseUrl } from "@/lib/site";

export const metadata: Metadata = {
  title: "Rate limits",
  description:
    "QrioSera Platform rate limits: 20 generation requests per minute per API key, 120 tokenize requests per minute, 2,000 requests per rolling 24 hours per account, response headers and backoff guidance.",
};

export default async function RateLimitsPage() {
  const baseUrl = await getBaseUrl();

  const limit429 = `HTTP/1.1 429 Too Many Requests
Retry-After: 42
X-RateLimit-Limit-Requests: 20
X-RateLimit-Remaining-Requests: 0
X-RateLimit-Reset-Requests: 42

{
  "error": {
    "message": "Rate limit reached: 20 requests per minute for this API key. Retry in 42s.",
    "type": "rate_limit_error",
    "code": "rate_limit_exceeded"
  }
}`;

  const pythonBackoff = `import os
import time
import requests

def generate_with_retry(payload: dict, attempts: int = 3) -> dict:
    url = "${baseUrl}/v1/generations"
    headers = {"Authorization": f"Bearer {os.environ['QRIOSERA_API_KEY']}"}

    for attempt in range(attempts):
        res = requests.post(url, headers=headers, json=payload, timeout=110)
        if res.status_code != 429:
            res.raise_for_status()
            return res.json()

        code = res.json().get("error", {}).get("code")
        wait = int(res.headers.get("Retry-After", "10"))
        if code == "daily_quota_exceeded" or attempt == attempts - 1:
            raise RuntimeError(f"Rate limited ({code}); retry after {wait}s")
        time.sleep(wait)

    raise RuntimeError("unreachable")`;

  return (
    <>
      <PageHead
        eyebrow="Documentation · API reference"
        title="Rate limits"
        lead="The free beta runs on a single CPU inference server, so requests are limited to keep it fair and responsive. Limits are sliding windows — there is no fixed-minute reset, and every response tells you where you stand."
      />

      <Callout tone="info" title="Free beta limits">
        {LIMITS.requestsPerMinute} generation requests per minute per API key · {LIMITS.tokenizePerMinute} tokenize
        requests per minute per key · {formatNumber(LIMITS.requestsPerDay)} generation requests per rolling 24 hours
        per account · up to {LIMITS.maxActiveKeys} active keys · {LIMITS.maxNewTokens} output tokens and{" "}
        {LIMITS.maxPromptChars} prompt characters per request.
      </Callout>

      <h2 id="limits">Limits at a glance</h2>
      <div className="table-wrap scroll-thin">
        <table>
        <thead>
          <tr>
            <th>Limit</th>
            <th>Value</th>
            <th>Window</th>
            <th>Scope</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Generation requests</td>
            <td className="font-mono text-[12.5px]">{LIMITS.requestsPerMinute}</td>
            <td>Sliding 60 seconds</td>
            <td>Per API key (playground without a key: per account)</td>
          </tr>
          <tr>
            <td>Generation requests</td>
            <td className="font-mono text-[12.5px]">{formatNumber(LIMITS.requestsPerDay)}</td>
            <td>Rolling 24 hours</td>
            <td>Per account — shared by all keys, API and Playground</td>
          </tr>
          <tr>
            <td>Public landing-page demo</td>
            <td className="font-mono text-[12.5px]">{LIMITS.demo.requests}</td>
            <td>Rolling 5 minutes</td>
            <td>Per hashed IP address</td>
          </tr>
          <tr>
            <td>Prompt length</td>
            <td className="font-mono text-[12.5px]">{LIMITS.maxPromptChars} characters</td>
            <td>Per request</td>
            <td>{LIMITS.demo.maxPromptChars} characters on the public demo</td>
          </tr>
          <tr>
            <td>Output length</td>
            <td className="font-mono text-[12.5px]">{LIMITS.maxNewTokens} tokens</td>
            <td>Per request</td>
            <td>{LIMITS.demo.maxNewTokens} tokens on the public demo</td>
          </tr>
          <tr>
            <td>Active API keys</td>
            <td className="font-mono text-[12.5px]">{LIMITS.maxActiveKeys}</td>
            <td>—</td>
            <td>Per account (revoked keys don’t count)</td>
          </tr>
          <tr>
            <td>Upstream timeout</td>
            <td className="font-mono text-[12.5px]">100 s</td>
            <td>Per request</td>
            <td>Gateway aborts with <code>504 upstream_timeout</code></td>
          </tr>
          <tr>
            <td>Tokenizer calls</td>
            <td className="font-mono text-[12.5px]">{LIMITS.tokenizePerMinute}</td>
            <td>Sliding 60 seconds</td>
            <td>
              Per API key — <code>POST /v1/tokenize</code> uses its own bucket and never consumes generation quota
            </td>
          </tr>
          <tr>
            <td>Credential failures</td>
            <td className="font-mono text-[12.5px]">10 / 30</td>
            <td>Rolling 15 minutes</td>
            <td>
              Failed sign-ins per email / per IP; 5 sign-ups per IP per hour; 5 wrong current passwords per account
              per 15 minutes; 5 wrong two-factor codes per account per 15 minutes
            </td>
          </tr>
          <tr>
            <td>Showcase reports</td>
            <td className="font-mono text-[12.5px]">10</td>
            <td>Rolling 1 hour</td>
            <td>Per hashed IP address (signed-in or anonymous)</td>
          </tr>
        </tbody>
        </table>
      </div>

      <h2 id="counting">How requests are counted</h2>
      <ul>
        <li>
          <strong>Sliding windows, reserved atomically.</strong> A request reserves a slot when it is admitted and
          counts until exactly one minute (or 24 hours) later — the window does not reset on the clock boundary.
          Admission is a single conditional database insert, so concurrent requests cannot overshoot a limit.
        </li>
        <li>
          <strong>What counts.</strong> Every authenticated call to <code>/v1/generations</code> and every Playground
          generation reserves slots before validation and before calling the model. That includes validation errors (
          <code>400</code>) and upstream failures (<code>502</code>–<code>504</code>), because the request reached the
          gateway. Rejected requests never reserve a slot, so retrying after a <code>429</code> never extends it;{" "}
          <code>429</code> responses are also excluded from every usage view.
        </li>
        <li>
          <strong>What doesn’t count.</strong> Rejected authentication (no or invalid key), tokenization and the public
          demo. Each has its own separate counter and never touches account generation quotas.
        </li>
        <li>
          <strong>Two limits apply at once.</strong> Each API key has its own {LIMITS.requestsPerMinute} RPM bucket, and
          all of your keys plus Playground calls share the {formatNumber(LIMITS.requestsPerDay)} requests/24h account
          quota. A request must satisfy both to run; if the second bucket is full, the first reservation is released.
        </li>
        <li>
          <strong>Credential budgets.</strong> Sign-in failures are counted per IP and per email hash, sign-ups per IP,
          wrong current passwords per account and wrong two-factor codes per account. Showcase reports use a
          separate 10-per-hour bucket per IP. Raw IPs and emails are never stored — only salted hashes.
        </li>
      </ul>

      <h2 id="headers">Rate limit headers</h2>
      <p>
        Successful responses, validation errors and <code>429</code> responses include:
      </p>
      <div className="table-wrap scroll-thin">
        <table>
        <thead>
          <tr>
            <th>Header</th>
            <th>Description</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>
              <code>x-ratelimit-limit-requests</code>
            </td>
            <td>The per-minute request limit for the key used (20 on the free beta).</td>
          </tr>
          <tr>
            <td>
              <code>x-ratelimit-remaining-requests</code>
            </td>
            <td>
              Requests left in the per-minute window after this request. This also reflects the tighter of the
              per-minute and 24-hour limits, so it can be smaller than 20 minus your minute usage.
            </td>
          </tr>
          <tr>
            <td>
              <code>x-ratelimit-reset-requests</code>
            </td>
            <td>Seconds until the oldest request leaves the sliding one-minute window.</td>
          </tr>
          <tr>
            <td>
              <code>retry-after</code>
            </td>
            <td>
              Seconds to wait before retrying. Present on <code>429</code> responses for either the minute limit or the
              24-hour quota.
            </td>
          </tr>
        </tbody>
        </table>
      </div>
      <p>
        Limit headers describe the per-minute window. The <code>429</code> error body’s <code>code</code> tells you
        which limit was hit.
      </p>

      <h2 id="handling-429">Handling 429 responses</h2>
      <p>When a limit is reached the API returns HTTP 429 with the standard error shape:</p>
      <CodeBlock code={limit429} lang="bash" filename="429 Too Many Requests" />
      <ul>
        <li>
          <code>rate_limit_exceeded</code> — the {LIMITS.requestsPerMinute} requests/minute limit for this key (or the
          Playground). <code>Retry-After</code> is small: between 1 and 60 seconds.
        </li>
        <li>
          <code>daily_quota_exceeded</code> — the {formatNumber(LIMITS.requestsPerDay)} requests/24h account quota.
          <code>Retry-After</code> can be hours; don’t busy-retry.
        </li>
        <li>
          <code>demo_rate_limit_exceeded</code> — the public landing-page demo used its {LIMITS.demo.requests} tries
          for the current 5 minutes (per hashed IP).
        </li>
        <li>
          <code>signup_rate_limited</code> / <code>too_many_attempts</code> — credential endpoints only: too many
          accounts created from one IP, or too many failed sign-ins / wrong current passwords / wrong two-factor
          verification codes.
        </li>
        <li>
          <code>report_rate_limited</code> — more than 10 showcase reports from one IP in an hour.
        </li>
      </ul>
      <p>Sleep for at least <code>Retry-After</code> seconds before trying again. A small retry loop:</p>
      <CodeBlock code={pythonBackoff} lang="python" filename="retry.py" />

      <Callout tone="info" title="Plan around the CPU">
        Upstream generations run one at a time behind a lock, so firing 20 concurrent requests won’t make them finish
        sooner — they queue. For a chat-like UI, cap <code>max_new_tokens</code> around 60–120, disable the submit
        button while a request is in flight, and show a progress state. If you need higher limits,{" "}
        <Link href="/docs/models#license">self-host the weights</Link> — there is no limit to remove on your own
        hardware.
      </Callout>

      <NextLinks
        links={[
          {
            href: "/docs/errors",
            title: "Errors",
            blurb: "Every error code, HTTP status and what to do about it.",
          },
          {
            href: "/docs/generations",
            title: "Generate text",
            blurb: "Parameters, response fields and finish reasons.",
          },
          {
            href: "/docs/models",
            title: "Models & model card",
            blurb: "Why the limits exist and how to run QrioSera-1 yourself.",
          },
        ]}
      />
    </>
  );
}
