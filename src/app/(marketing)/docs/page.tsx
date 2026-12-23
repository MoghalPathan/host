// Documentation home: quickstart, endpoint map and links into the reference.

import type { Metadata } from "next";
import Link from "next/link";
import { CodeBlock } from "@/components/CodeBlock";
import { Callout, EndpointBadge, NextLinks, PageHead } from "@/components/docs/DocsBits";
import { formatNumber } from "@/lib/format";
import { LIMITS, MODEL } from "@/lib/model-info";
import { getBaseUrl } from "@/lib/site";

export const metadata: Metadata = {
  title: "Documentation",
  description:
    "Everything you need to call QrioSera-1 from your own apps: authentication, text generation, tokenization, rate limits, errors and runnable examples.",
};

export default async function DocsIntroPage() {
  const baseUrl = await getBaseUrl();

  const quickstart = `export QRIOSERA_API_KEY="qs_live_your_key_here"

curl ${baseUrl}/v1/generations \\
  -H "Authorization: Bearer $QRIOSERA_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "prompt": "Once upon a time, a little robot named Pip",
    "max_new_tokens": 120
  }'`;

  const quickstartResponse = `{
  "id": "gen_3f9a2c71e0b84d15",
  "object": "generation",
  "model": "qriosera-1",
  "created": 1767225600,
  "prompt": "Once upon a time, a little robot named Pip",
  "text": " lived in a small town. One day, Pip met a little boy who had lost his favorite toy …",
  "finish_reason": "eos",
  "usage": {
    "prompt_tokens": 10,
    "completion_tokens": 84,
    "total_tokens": 94
  },
  "latency_ms": 6010
}`;

  return (
    <>
      <PageHead
        eyebrow="Documentation"
        title="Build with QrioSera-1."
        lead="QrioSera Platform puts a small, open story model behind a clean HTTP API — with API keys, published limits, usage logs and a playground. These docs cover every endpoint, parameter and error, and stay honest about what the model can do."
      />

      <Callout tone="info" title="Free during beta">
        No credit card, no trial clock. {LIMITS.requestsPerMinute} requests per minute per API key and{" "}
        {formatNumber(LIMITS.requestsPerDay)} requests per rolling 24 hours per account.{" "}
        <Link href="/signup">Create an account</Link> to get a key in under a minute.
      </Callout>

      <h2>How it works</h2>
      <p>
        QrioSera-1 is a {formatNumber(MODEL.params)}-parameter, decoder-only GPT trained from scratch on{" "}
        {formatNumber(MODEL.trainStories)} TinyStories. It is a <strong>text continuation</strong> model: give it the
        first line of a simple children’s story and it writes what comes next. It is not a chat assistant.
      </p>
      <ol>
        <li>
          <strong>Create an account</strong> — you land in the console with your own dashboard.
        </li>
        <li>
          <strong>Generate an API key</strong> in{" "}
          <Link href="/dashboard/keys">Dashboard → API keys</Link>. The full key is shown once; only a hash is stored.
        </li>
        <li>
          <strong>Call the API</strong> with{" "}
          <code>POST /v1/generations</code> (or experiment in the{" "}
          <Link href="/playground">Playground</Link> first). Every call is logged to your account with token counts and
          latency.
        </li>
      </ol>

      <h2 id="quickstart">Quickstart</h2>
      <p>
        Grab a key from the dashboard and make your first request. This example uses only <code>curl</code> and the
        defaults for every parameter except <code>max_new_tokens</code>.
      </p>
      <CodeBlock code={quickstart} lang="bash" filename="Terminal" />
      <p>A successful response looks like this:</p>
      <CodeBlock code={quickstartResponse} lang="json" filename="200 OK · application/json" />
      <p>
        The <code>text</code> field contains <strong>only the continuation</strong> — the prompt you sent is not
        repeated. If you want the full story, concatenate <code>prompt + text</code> exactly as sent and received (the
        continuation may start with a space).
      </p>

      <h2>Base URL</h2>
      <p>
        All endpoints are relative to the origin you are reading these docs on. This deployment’s base URL is:
      </p>
      <CodeBlock code={baseUrl} lang="json" filename="Base URL" compact />
      <p>
        No SDK is required — anything that can send an HTTPS request with JSON works. <Link href="/docs/examples">Examples</Link>{" "}
        are available for cURL, Python and JavaScript.
      </p>

      <h2>Endpoints at a glance</h2>
      <EndpointBadge method="POST" path="/v1/generations" />
      <p>
        Generate a continuation for a prompt. Requires a Bearer API key. Counts against your rate limits and quotas.
      </p>
      <EndpointBadge method="POST" path="/v1/tokenize" />
      <p>
        Inspect how QrioSera-1’s byte-level BPE tokenizer splits text. Requires a Bearer API key. Local computation — it
        does not count against generation quotas.
      </p>
      <EndpointBadge method="GET" path="/v1/models" />
      <p>Public model catalog. No authentication required.</p>
      <EndpointBadge method="GET" path="/v1/openapi.json" />
      <p>
        Machine-readable OpenAPI 3.1 description of this API, generated from the same limits the routes enforce. No
        authentication required.
      </p>
      <EndpointBadge method="GET" path="/api/status" />
      <p>
        Live platform + upstream model-server status as JSON. No authentication required. A lightweight{" "}
        <code>GET /api/health</code> only checks that the platform itself is up. On this hostname,{" "}
        <code>GET /health</code> belongs to the QrioSera-1 inference server and reports its status and parameter count.
      </p>
      <EndpointBadge method="GET" path="/api/repo" />
      <p>
        Cached snapshot of the <Link href="/model">QrioSera training repository</Link> — overview, recent commits and
        the root tree. No authentication required; <code>live: false</code> means GitHub could not be reached.
      </p>

      <Callout tone="warn" title="Keep your key server-side">
        API keys identify your account and are never exposed to the upstream model server by the browser. Don’t embed a
        key in client-side JavaScript or commit it to a repository — proxy requests through your own backend instead.
      </Callout>

      <NextLinks
        links={[
          {
            href: "/docs/authentication",
            title: "Authentication",
            blurb: "How API keys work, how to send them, and how to revoke one.",
          },
          {
            href: "/docs/generations",
            title: "Generate text",
            blurb: "Every parameter and response field of POST /v1/generations.",
          },
          {
            href: "/docs/examples",
            title: "Examples",
            blurb: "Copy-paste Python, Node.js and cURL scripts with retries.",
          },
          {
            href: "/docs/models",
            title: "Models & model card",
            blurb: "What QrioSera-1 is, how it was trained, and what it can’t do.",
          },
          {
            href: "/docs/training",
            title: "Train it yourself",
            blurb: "Train QrioSera-1 from scratch, serve it locally and point the platform at it.",
          },
          {
            href: "/model",
            title: "Model & training repository",
            blurb: "The live GitHub repository, training pipeline and inference server behind the API.",
          },
        ]}
      />
    </>
  );
}
