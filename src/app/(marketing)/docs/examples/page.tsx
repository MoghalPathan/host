// Copy-paste Python, Node, browser and curl clients with retry handling.

import type { Metadata } from "next";
import Link from "next/link";
import { CodeBlock } from "@/components/CodeBlock";
import { Callout, NextLinks, PageHead } from "@/components/docs/DocsBits";
import { getBaseUrl } from "@/lib/site";

export const metadata: Metadata = {
  title: "Examples",
  description:
    "Copy-paste examples for calling the QrioSera API from Python, Node.js, the browser and curl, with retries and rate-limit handling.",
};

export default async function ExamplesPage() {
  const baseUrl = await getBaseUrl();

  const pythonExample = `# generate.py — pip install requests
import os
import time
import requests

BASE_URL = "__BASE_URL__"
API_KEY = os.environ["QRIOSERA_API_KEY"]

def generate(prompt: str, attempts: int = 3, **params) -> dict:
    for attempt in range(attempts):
        res = requests.post(
            f"{BASE_URL}/v1/generations",
            headers={"Authorization": f"Bearer {API_KEY}"},
            json={"prompt": prompt, "max_new_tokens": 120, **params},
            timeout=110,
        )
        if res.status_code == 429 and attempt < attempts - 1:
            wait = int(res.headers.get("Retry-After", "10"))
            print(f"Rate limited — retrying in {wait}s")
            time.sleep(wait)
            continue
        res.raise_for_status()
        return res.json()
    raise RuntimeError("Rate limited too many times")

story = generate(
    "Once upon a time, a little robot named Pip",
    max_new_tokens=120,
    temperature=0.8,
    top_k=40,
)
print(story["prompt"] + story["text"])
print(story["usage"])          # prompt / completion / total tokens
print(story["finish_reason"])  # "eos" or "length"`;

  const nodeExample = `// generate.mjs — Node.js 18+
const BASE_URL = process.env.QRIOSERA_BASE_URL ?? "__BASE_URL__";
const API_KEY = process.env.QRIOSERA_API_KEY;

export async function generate(prompt, params = {}) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(\`\${BASE_URL}/v1/generations\`, {
      method: "POST",
      headers: {
        Authorization: \`Bearer \${API_KEY}\`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ prompt, max_new_tokens: 120, ...params }),
    });

    if (res.status === 429 && attempt < 2) {
      const wait = Number(res.headers.get("retry-after") ?? 10);
      console.log(\`Rate limited — retrying in \${wait}s\`);
      await new Promise((resolve) => setTimeout(resolve, wait * 1000));
      continue;
    }

    const data = await res.json();
    if (!res.ok) throw new Error(\`\${data.error.code}: \${data.error.message}\`);

    console.log("remaining this minute:", res.headers.get("x-ratelimit-remaining-requests"));
    return data;
  }
  throw new Error("Rate limited three times in a row");
}

const story = await generate("The little dragon was afraid of the dark, so");
console.log(story.prompt + story.text);
console.log(story.usage);`;

  const browserExample = `// CORS is enabled, so browsers can call the API directly —
// but any key in client-side code is public. For real apps, call the API
// from your own backend and send only \`prompt\` + \`text\` to the browser.
const res = await fetch("__BASE_URL__/v1/generations", {
  method: "POST",
  headers: {
    Authorization: \`Bearer \${window.prompt("Paste a QRIOSERA API key (development only)")}\`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({
    prompt: "Once upon a time, a little robot named Pip",
    max_new_tokens: 80,
  }),
});

const generation = await res.json();
if (!res.ok) throw new Error(generation.error.message);
document.querySelector("#story").textContent = generation.prompt + generation.text;`;

  const tokenizeExample = `curl __BASE_URL__/v1/tokenize \\
  -H "Authorization: Bearer $QRIOSERA_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"text": "Once upon a time, a little robot named Pip"}'`;

  const withBase = (template: string) => template.replaceAll("__BASE_URL__", baseUrl);

  return (
    <>
      <PageHead
        eyebrow="Documentation · Examples"
        title="Examples"
        lead="Complete, runnable clients for the most common stacks. Each one sends a prompt, waits patiently for the CPU model, retries politely on 429, and prints the continuation with its token usage."
      />

      <Callout tone="info" title="Before you copy">
        Every example reads your key from the <code>QRIOSERA_API_KEY</code> environment variable and uses{" "}
        <code>{baseUrl}</code> as the base URL. Create a key in{" "}
        <Link href="/dashboard/keys">Dashboard → API keys</Link> first.
      </Callout>

      <h2 id="python">Python</h2>
      <p>
        Install the one dependency (<code>pip install requests</code>), export your key, and run the script. The{" "}
        <code>timeout=110</code> is deliberate: longer stories on the CPU server can take tens of seconds.
      </p>
      <CodeBlock code={withBase(pythonExample)} lang="python" filename="generate.py" />

      <h2 id="node">Node.js 18+</h2>
      <p>
        Node 18 and newer ship <code>fetch</code>, so this example has no dependencies. Save it as an{" "}
        <code>.mjs</code> file (top-level <code>await</code>) or wrap it in an async <code>main()</code>.
      </p>
      <CodeBlock code={withBase(nodeExample)} lang="js" filename="generate.mjs" />

      <h2 id="browser">Browser (fetch)</h2>
      <p>
        The <code>/v1</code> endpoints send permissive CORS headers, so a browser can call them. That is convenient for
        local experiments behind a prompt, but <strong>never ship a real key in front-end code</strong> — anyone can
        read it. In production, keep the key on your server and proxy the request.
      </p>
      <CodeBlock code={withBase(browserExample)} lang="js" filename="browser-console.js" />

      <h2 id="tokenize">Inspecting tokens with cURL</h2>
      <p>
        Tokenization is local and free — call it as often as you like while testing prompts and output lengths.
      </p>
      <CodeBlock code={withBase(tokenizeExample)} lang="bash" filename="Terminal" />
      <p>
        The response returns <code>ids</code>, readable <code>tokens</code> (with spaces shown as <code>Ġ</code>), and{" "}
        <code>count</code>. See <Link href="/docs/tokenize">Tokenize text</Link> for the full response.
      </p>

      <h2 id="playground">No-code option: the Playground</h2>
      <p>
        If you’d rather explore before writing code, the{" "}
        <Link href="/playground">Playground</Link> runs the same model with sliders for output length, temperature and{" "}
        <code>top_k</code>. Runs are saved to your usage log and in-session history, and you can pick which API key
        they’re billed to.
      </p>

      <NextLinks
        links={[
          {
            href: "/docs/generations",
            title: "Generate text",
            blurb: "Every parameter, response field and header explained.",
          },
          {
            href: "/docs/errors",
            title: "Errors",
            blurb: "Error codes and the retry rules these examples follow.",
          },
          {
            href: "/docs/rate-limits",
            title: "Rate limits",
            blurb: "Limits, windows and the headers returned with each response.",
          },
        ]}
      />
    </>
  );
}
