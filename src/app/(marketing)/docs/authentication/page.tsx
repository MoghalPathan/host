// Authentication reference for API keys, headers and error cases.

import type { Metadata } from "next";
import Link from "next/link";
import { CodeBlock } from "@/components/CodeBlock";
import { Callout, NextLinks, PageHead } from "@/components/docs/DocsBits";
import { LIMITS } from "@/lib/model-info";
import { getBaseUrl } from "@/lib/site";

export const metadata: Metadata = {
  title: "Authentication",
  description: "Authenticate QrioSera API requests with API keys sent as Authorization: Bearer headers.",
};

export default async function AuthenticationPage() {
  const baseUrl = await getBaseUrl();

  const headerExample = `Authorization: Bearer qs_live_YOUR_KEY_HERE
Content-Type: application/json`;

  const envExample = `# Keep the key in an environment variable, not in source control
export QRIOSERA_API_KEY="qs_live_…"

curl ${baseUrl}/v1/generations \\
  -H "Authorization: Bearer $QRIOSERA_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"prompt": "Once upon a time, there was a tiny turtle who"}'

# The same header works for the tokenizer
curl ${baseUrl}/v1/tokenize \\
  -H "Authorization: Bearer $QRIOSERA_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"text": "Once upon a time"}'`;

  const errorExample = `{
  "error": {
    "message": "Invalid or revoked API key. Check the key value or create a new one in your dashboard.",
    "type": "authentication_error",
    "code": "invalid_api_key"
  }
}`;

  return (
    <>
      <PageHead
        eyebrow="Documentation · Getting started"
        title="Authentication"
        lead="Every generation and tokenization request is authenticated with an API key tied to your account. Keys are sent in the Authorization header using the Bearer scheme."
      />

      <h2>How requests are authenticated</h2>
      <p>
        Send your key as a Bearer token on every request to <code>/v1/generations</code> and <code>/v1/tokenize</code>:
      </p>
      <CodeBlock code={headerExample} lang="bash" filename="Request headers" />
      <p>
        <code>GET /v1/models</code>, <code>GET /api/status</code>, <code>GET /v1/openapi.json</code> and <code>GET /api/health</code> are public and do not
        require a key. Keys are accepted server-side only — the platform proxies generation to the QrioSera-1 inference
        server, so your key never leaves the platform.
      </p>

      <h2 id="creating-a-key">Creating a key</h2>
      <ol>
        <li>
          <Link href="/signup">Create a free account</Link> (or <Link href="/login">sign in</Link>).
        </li>
        <li>
          Open <Link href="/dashboard/keys">Dashboard → API keys</Link> and choose <strong>Create API key</strong>.
        </li>
        <li>
          Give it a name that says where it lives — <code>production</code>, <code>local-dev</code>,{" "}
          <code>notebook</code> — then copy the full key from the reveal panel.
        </li>
      </ol>
      <Callout tone="warn" title="The full key is shown exactly once">
        We store only a SHA-256 hash of the key (plus a short prefix and the last 4 characters for display). If you lose
        the secret, revoke the key and create a new one — it cannot be recovered.
      </Callout>

      <h2>Key format</h2>
      <ul>
        <li>
          Every key starts with <code>qs_live_</code> followed by 32 URL-safe characters (192 bits of randomness).
        </li>
        <li>
          In the dashboard and usage logs, keys are displayed as their first 12 characters and last 4, for example{" "}
          <code>qs_live_Ab3d••••4f2a</code>.
        </li>
        <li>
          You can hold up to <strong>{LIMITS.maxActiveKeys} active keys</strong> at once. The limit applies per account;
          revoked keys do not count.
        </li>
        <li>
          Each key has its own <strong>{LIMITS.requestsPerMinute} requests/minute</strong> limit, while the{" "}
          {LIMITS.requestsPerDay.toLocaleString("en-US")} requests/24h quota is shared across your account.
        </li>
      </ul>

      <h2>Calling the API with your key</h2>
      <p>
        Store the key in an environment variable in your app, CI or hosting provider. The example below calls both
        authenticated endpoints:
      </p>
      <CodeBlock code={envExample} lang="bash" filename="Terminal" />

      <h2>Revoking and rotating keys</h2>
      <p>
        Choose <strong>Revoke</strong> next to any key in the dashboard to disable it immediately. Any request still
        using that key starts returning <code>401 invalid_api_key</code> right away; the key remains in your list
        (marked revoked) with its historical usage until you delete it permanently.
      </p>
      <p>
        To replace a leaked secret without changing the key&apos;s identity, choose <strong>Rotate</strong> next to it.
        The dashboard shows the new secret once, the old one returns <code>401 invalid_api_key</code> immediately, and
        the key keeps its id, name and usage history. Revoked keys cannot be rotated. You can also rotate with no
        downtime by creating a second key, deploying it, confirming traffic has moved over, then revoking the old one.
      </p>

      <h2>Authentication errors</h2>
      <p>
        Missing, malformed, unknown or revoked keys all return HTTP <code>401</code> with{" "}
        <code>type: &quot;authentication_error&quot;</code> and a <code>WWW-Authenticate: Bearer</code> response header:
      </p>
      <CodeBlock code={errorExample} lang="json" filename="401 Unauthorized" />
      <ul>
        <li>
          <code>missing_api_key</code> — no <code>Authorization</code> header was sent.
        </li>
        <li>
          <code>invalid_api_key</code> — the header isn’t a valid Bearer value, or the key is unknown or revoked.
        </li>
      </ul>
      <p>
        Unauthenticated attempts are never logged to any account’s usage. See <Link href="/docs/errors">Errors</Link> for
        every error code.
      </p>

      <NextLinks
        links={[
          {
            href: "/docs/generations",
            title: "Generate text",
            blurb: "Parameters, response fields and finish reasons for POST /v1/generations.",
          },
          {
            href: "/docs/rate-limits",
            title: "Rate limits",
            blurb: "How limits are counted and how to back off when you hit one.",
          },
        ]}
      />
    </>
  );
}
