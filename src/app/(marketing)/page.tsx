// Marketing landing page: hero, live demo, feature grid, API showcase, model card, pricing, FAQ and CTA.

import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  Ban,
  Braces,
  ChartNoAxesColumn,
  Check,
  CheckCircle2,
  CircleCheck,
  ExternalLink,
  FileJson,
  FlaskConical,
  Gauge,
  KeyRound,
  Plus,
  Sparkles,
} from "lucide-react";
import { getCurrentUser } from "@/lib/auth";
import { getBaseUrl } from "@/lib/site";
import { countTokens } from "@/lib/tokenizer";
import { LIMITS, MODEL, SITE } from "@/lib/model-info";
import { formatCompact, formatNumber } from "@/lib/format";
import { LiveDemo } from "@/components/landing/LiveDemo";
import { CodeTabs, type CodeTab } from "@/components/CodeTabs";
import { StatusPill } from "@/components/StatusPill";
import { LogoMark } from "@/components/Logo";
import { GitHubIcon } from "@/components/SiteFooter";

export const metadata: Metadata = {
  title: { absolute: SITE.title },
  description: SITE.description,
  alternates: { canonical: "/" },
};

/* Illustrative sample used in the hero and the response tab — text and token counts are real. */
const DEMO_PROMPT = "One day, a little girl named Mia found a shiny red ball in the garden.";
const DEMO_CONTINUATION =
  ' She was very happy. She showed the ball to her mom. Her mom said, "That\'s a pretty ball, Mia! Let\'s play with it."';

const STATS = [
  { value: formatCompact(MODEL.params), label: "parameters" },
  { value: "500k", label: "TinyStories" },
  { value: MODEL.valLoss.toFixed(2), label: "validation loss" },
  { value: formatNumber(MODEL.vocab), label: "BPE vocabulary" },
  { value: String(MODEL.context), label: "token context" },
  { value: "Apache-2.0", label: "open weights" },
];

const FEATURES = [
  {
    icon: KeyRound,
    title: "API keys, handled properly",
    body: "Create up to 10 active keys, copy a key once at creation, and revoke it instantly. We store only a SHA-256 hash — never the key itself.",
    link: { label: "How authentication works", href: "/docs/authentication" },
  },
  {
    icon: ChartNoAxesColumn,
    title: "Usage you can actually see",
    body: "Requests, output tokens, error rate and latency charted by day, broken down per API key, with a live request log for debugging.",
    link: null,
  },
  {
    icon: FlaskConical,
    title: "A playground that ships with the API",
    body: "Tune output length, temperature and top-k, run the real model in a focused workspace, and keep a history of what you tried.",
    link: { label: "Open the playground", href: "/playground" },
  },
  {
    icon: Gauge,
    title: "Limits that are written down",
    body: "20 requests per minute per key and 2,000 per rolling day on the free beta — with sliding windows, clear 429s and Retry-After headers.",
    link: { label: "Read the rate limits", href: "/docs/rate-limits" },
  },
  {
    icon: Braces,
    title: "Tokens, not guesses",
    body: "POST /v1/tokenize runs the exact byte-level BPE tokenizer QrioSera-1 was trained with, so your token math matches the model’s.",
    link: { label: "Try the tokenizer", href: "/docs/tokenize" },
  },
  {
    icon: FileJson,
    title: "Boring, predictable JSON",
    body: "One generation endpoint with named parameters, typed error codes, request IDs and CORS enabled. If your stack can POST JSON, it can call QrioSera.",
    link: { label: "See the API reference", href: "/docs/generations" },
  },
];

const FAQS: Array<{ q: string; a: string }> = [
  {
    q: "Is QrioSera-1 a chatbot like ChatGPT?",
    a: "No. QrioSera-1 is a 29.4M-parameter GPT-style model trained on TinyStories. It continues text: give it the opening of a simple children’s story and it writes the next sentences. It does not follow instructions or answer general questions well.",
  },
  {
    q: "What exactly does POST /v1/generations return?",
    a: "A JSON object with text (only the newly generated continuation, not your prompt), finish_reason (eos or length), a usage block with exact prompt and completion token counts, latency_ms and a request id. Rate-limit headers are included on every response.",
  },
  {
    q: "Does it stream tokens?",
    a: "Not yet. Each request returns a single JSON response. Because the upstream model runs on CPU, a 200-token story can take 10–25 seconds. The gateway waits up to 100 seconds before returning a 504 upstream_timeout error.",
  },
  {
    q: "Are my prompts stored?",
    a: "For signed-in API and playground requests we store a 140-character preview with the request log so you can debug your own usage; only you can see it. Prompts from the public landing-page demo are not stored — only counters. Prompts are never used to train anything.",
  },
  {
    q: "Why is it free?",
    a: "QrioSera Platform is in open beta. The model server is modest CPU hardware, so the free limits exist to keep it responsive for everyone. No credit card is required and there is no trial clock.",
  },
  {
    q: "Can I use it in a commercial app?",
    a: "The QrioSera-1 weights and training code are Apache-2.0, so you can self-host them for any purpose. The hosted beta is offered as-is with the published rate limits and no uptime SLA — for production guarantees, run the upstream server yourself.",
  },
  {
    q: "Where is the model actually served from?",
    a: "The inference server is a small CPU machine behind the qriosera.duckdns.org DuckDNS host, running the FastAPI app from the QrioSera repo. The platform proxies generation requests server-side, so your API keys never touch the browser or the model server.",
  },
];

export default async function HomePage() {
  const [user, baseUrl] = await Promise.all([getCurrentUser(), getBaseUrl()]);
  const authenticated = Boolean(user);

  const promptTokens = countTokens(DEMO_PROMPT);
  const completionTokens = countTokens(DEMO_CONTINUATION.trim());

  const curlSnippet = `curl ${baseUrl}/v1/generations \\
  -H "Authorization: Bearer $QRIOSERA_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "prompt": "Once upon a time, a little robot named Pip",
    "max_new_tokens": 160,
    "temperature": 0.8,
    "top_k": 40
  }'`;

  const pythonSnippet = `import os
import requests

resp = requests.post(
    "${baseUrl}/v1/generations",
    headers={"Authorization": f"Bearer {os.environ['QRIOSERA_API_KEY']}"},
    json={
        "prompt": "Once upon a time, a little robot named Pip",
        "max_new_tokens": 160,
        "temperature": 0.8,
        "top_k": 40,
    },
    timeout=110,
)
resp.raise_for_status()
data = resp.json()

print(data["text"])           # the continuation only
print(data["usage"])          # exact token counts
print(data["finish_reason"])  # "eos" or "length"`;

  const jsSnippet = `const res = await fetch("${baseUrl}/v1/generations", {
  method: "POST",
  headers: {
    Authorization: \`Bearer \${process.env.QRIOSERA_API_KEY}\`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({
    prompt: "Once upon a time, a little robot named Pip",
    max_new_tokens: 160,
    temperature: 0.8,
    top_k: 40,
  }),
});

if (!res.ok) throw new Error((await res.json()).error.message);
const generation = await res.json();
console.log(generation.text, generation.usage);`;

  const responseSnippet = JSON.stringify(
    {
      id: "gen_7c1e0a9b2d4f6a81",
      object: "generation",
      model: MODEL.id,
      created: 1767225600,
      prompt: DEMO_PROMPT,
      text: DEMO_CONTINUATION,
      finish_reason: "length",
      usage: {
        prompt_tokens: promptTokens,
        completion_tokens: completionTokens,
        total_tokens: promptTokens + completionTokens,
      },
      latency_ms: 6120,
    },
    null,
    2,
  );

  const apiTabs: CodeTab[] = [
    { id: "curl", label: "cURL", lang: "bash", code: curlSnippet },
    { id: "python", label: "Python", lang: "python", code: pythonSnippet },
    { id: "js", label: "JavaScript", lang: "js", code: jsSnippet },
    { id: "response", label: "Response", lang: "json", code: responseSnippet },
  ];

  const startHref = authenticated ? "/dashboard" : "/signup";

  return (
    <>
      {/* ───────────────────────────── Hero ───────────────────────────── */}
      <section className="relative overflow-hidden border-b border-line">
        <div
          className="pointer-events-none absolute inset-0 bg-linegrid opacity-70 [mask-image:radial-gradient(ellipse_75%_65%_at_50%_18%,black,transparent)]"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute top-[-140px] right-[-8%] h-[460px] w-[560px] rounded-full bg-accent/15 blur-[120px]"
          aria-hidden="true"
        />
        <div className="wrap relative grid gap-16 pt-14 pb-20 sm:pt-18 lg:grid-cols-[1.02fr_0.98fr] lg:items-center lg:gap-10 lg:pt-24 lg:pb-28">
          <div className="animate-fade-up">
            <div className="inline-flex items-center gap-2.5 rounded-full border border-line bg-white/85 py-1 pr-3.5 pl-1.5 text-xs text-ink-soft shadow-sm backdrop-blur">
              <span className="rounded-full bg-ink px-2 py-[3px] font-mono text-[10px] tracking-[0.08em] text-paper uppercase">
                v1
              </span>
              <span>QrioSera-1 is live on the Platform</span>
            </div>

            <h1 className="mt-6 font-serif text-[44px] leading-[1.03] tracking-[-0.028em] text-ink sm:text-[58px] lg:text-[64px]">
              A small language model, <span className="text-accent">now with an API.</span>
            </h1>

            <p className="mt-6 max-w-xl text-[17px] leading-[1.7] text-ink-soft sm:text-[18px]">
              Give your app a story to tell. QrioSera-1 is a {formatCompact(MODEL.params)}-parameter GPT trained from
              scratch on 500,000 TinyStories — with API keys, usage logs and a playground ready to go.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link href={startHref} className="btn btn-accent btn-lg">
                {authenticated ? "Open your dashboard" : "Get your API key"}
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link href="/playground" className="btn btn-outline btn-lg">
                <Sparkles className="h-4 w-4 text-accent" />
                Try the playground
              </Link>
              <Link
                href="/docs"
                className="group inline-flex items-center gap-1.5 px-2 py-2 text-[14px] font-medium text-ink-soft transition hover:text-accent"
              >
                Read the docs
                <ArrowRight className="h-3.5 w-3.5 transition group-hover:translate-x-0.5" />
              </Link>
            </div>

            <ul className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2 text-[13px] text-muted">
              {["Free during beta", "No credit card", "Open weights · Apache-2.0"].map((item) => (
                <li key={item} className="flex items-center gap-1.5">
                  <Check className="h-3.5 w-3.5 text-good" aria-hidden="true" />
                  {item}
                </li>
              ))}
            </ul>
          </div>

          {/* Hero product visual */}
          <div className="relative animate-fade-up [animation-delay:140ms]">
            <div className="absolute -top-4 right-4 z-10 hidden items-center rounded-full border border-line bg-white px-3.5 py-1.5 shadow-[var(--shadow-card)] sm:flex">
              <StatusPill />
            </div>

            <div className="relative overflow-hidden rounded-[26px] border border-night-line bg-night text-night-text shadow-[0_44px_100px_-40px_rgba(13,16,21,0.6)]">
              <div className="flex items-center justify-between gap-3 border-b border-night-line/80 bg-night-2/60 px-5 py-3">
                <div className="flex items-center gap-1.5" aria-hidden="true">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#3a4354]" />
                  <span className="h-2.5 w-2.5 rounded-full bg-[#3a4354]" />
                  <span className="h-2.5 w-2.5 rounded-full bg-[#3a4354]" />
                </div>
                <span className="font-mono text-[11px] text-night-muted">POST /v1/generations</span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-good/30 bg-good/15 px-2 py-0.5 font-mono text-[10.5px] text-[#7fe0b0]">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#7fe0b0]" aria-hidden="true" />
                  200 OK
                </span>
              </div>

              <div className="p-5 sm:p-6">
                <div className="flex items-center justify-between gap-3">
                  <span className="font-mono text-[10.5px] tracking-[0.14em] text-night-muted uppercase">Request</span>
                  <span className="font-mono text-[10.5px] text-night-muted">application/json</span>
                </div>
                <div className="mt-2.5 rounded-xl border border-night-line/80 bg-night-2/70 p-3.5 font-mono text-[11.5px] leading-[1.75]">
                  <div>
                    <span className="text-[#93b4ff]">POST</span> <span className="text-[#dde3ee]">/v1/generations</span>
                  </div>
                  <div className="truncate text-night-muted">
                    Authorization: Bearer <span className="text-[#dde3ee]">qs_live_••••••••••••4f2a</span>
                  </div>
                  <div className="mt-2 text-[#dde3ee]">{"{"}</div>
                  <div className="pl-4 break-words text-[#dde3ee]">
                    <span className="text-[#8fc7ff]">&quot;prompt&quot;</span>:{" "}
                    <span className="text-[#9ed8a9]">&quot;One day, a little girl named Mia found a shiny red ball in the garden.&quot;</span>,
                  </div>
                  <div className="pl-4 text-[#dde3ee]">
                    <span className="text-[#8fc7ff]">&quot;max_new_tokens&quot;</span>:{" "}
                    <span className="text-[#f0b56b]">90</span>,{" "}
                    <span className="text-[#8fc7ff]">&quot;temperature&quot;</span>:{" "}
                    <span className="text-[#f0b56b]">0.8</span>
                  </div>
                  <div className="text-[#dde3ee]">{"}"}</div>
                </div>

                <div className="mt-5 flex items-center justify-between gap-3">
                  <span className="font-mono text-[10.5px] tracking-[0.14em] text-night-muted uppercase">Response</span>
                  <span className="font-mono text-[10.5px] text-night-muted">text · finish_reason: length</span>
                </div>
                <p className="mt-3 font-serif text-[19px] leading-[1.72] text-night-text sm:text-[20px]">
                  {DEMO_CONTINUATION}
                  <span
                    className="ml-0.5 inline-block h-[1.05em] w-[2px] translate-y-[0.16em] animate-blink bg-night-blue"
                    aria-hidden="true"
                  />
                </p>

                <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-white/10 pt-3.5 font-mono text-[10.5px] text-night-muted">
                  <span>
                    prompt_tokens <span className="text-night-text">{promptTokens}</span>
                  </span>
                  <span>
                    completion_tokens <span className="text-night-text">{completionTokens}</span>
                  </span>
                  <span className="ml-auto hidden sm:inline">key qs_live_…4f2a</span>
                </div>
              </div>
            </div>

            <div className="absolute -bottom-6 -left-3 z-10 hidden items-center gap-3 rounded-2xl border border-line bg-white px-4 py-3 shadow-[var(--shadow-card)] md:flex">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-good-soft text-good">
                <CircleCheck className="h-[18px] w-[18px]" />
              </span>
              <span>
                <span className="block text-[12.5px] leading-tight font-medium text-ink">Logged automatically</span>
                <span className="mt-0.5 block text-[11px] text-muted">usage, latency &amp; token counts</span>
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* ───────────────────────────── Stats ───────────────────────────── */}
      <section className="border-b border-line bg-paper-2/45">
        <div className="wrap grid grid-cols-2 gap-x-4 gap-y-7 py-9 text-center sm:grid-cols-3 lg:grid-cols-6">
          {STATS.map((s) => (
            <div key={s.label}>
              <p className="text-[26px] leading-none font-semibold tracking-[-0.03em] text-ink sm:text-[28px]">
                {s.value}
              </p>
              <p className="mt-2 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">{s.label}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ───────────────────────────── Live demo ───────────────────────────── */}
      <section id="demo" className="scroll-mt-24 border-b border-line py-20 sm:py-28">
        <div className="wrap grid gap-12 lg:grid-cols-[0.78fr_1.22fr] lg:items-start lg:gap-16">
          <div className="lg:sticky lg:top-28">
            <p className="eyebrow">Hands-on</p>
            <h2 className="mt-4 font-serif text-[36px] leading-[1.08] tracking-[-0.025em] text-ink sm:text-[44px]">
              Give it a first line.
              <br />
              It writes the rest.
            </h2>
            <p className="mt-5 text-[16px] leading-[1.7] text-ink-soft">
              This is the real QrioSera-1, not a recording. It runs on a small CPU server, so give it a few seconds —
              longer stories take longer.
            </p>
            <ul className="mt-7 space-y-3 text-[14.5px] leading-relaxed text-ink-soft">
              <li className="flex gap-2.5">
                <Check className="mt-1 h-4 w-4 shrink-0 text-good" aria-hidden="true" />
                <span>
                  <strong className="font-medium text-ink">6 free tries</strong> every 5 minutes — no account needed.
                </span>
              </li>
              <li className="flex gap-2.5">
                <Check className="mt-1 h-4 w-4 shrink-0 text-good" aria-hidden="true" />
                <span>
                  <strong className="font-medium text-ink">Best with simple children’s stories.</strong> It’s a story
                  model, not a chat assistant.
                </span>
              </li>
              <li className="flex gap-2.5">
                <Check className="mt-1 h-4 w-4 shrink-0 text-good" aria-hidden="true" />
                <span>
                  <strong className="font-medium text-ink">Nothing is scripted.</strong> Every generation is computed
                  on the spot.
                </span>
              </li>
            </ul>
            <div className="mt-8">
              <Link href={authenticated ? "/playground" : "/signup?next=/playground"} className="btn btn-primary">
                Open the full playground
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
              <p className="mt-3 max-w-xs text-[12.5px] leading-relaxed text-muted">
                Signed in, the playground unlocks every parameter, higher limits and saved usage history.
              </p>
            </div>
          </div>

          <LiveDemo authenticated={authenticated} />
        </div>
      </section>

      {/* ───────────────────────────── Features ───────────────────────────── */}
      <section id="features" className="border-b border-line py-20 sm:py-28">
        <div className="wrap">
          <div className="max-w-2xl">
            <p className="eyebrow">Everything in the box</p>
            <h2 className="mt-4 font-serif text-[36px] leading-[1.08] tracking-[-0.025em] text-ink sm:text-[44px]">
              From first request to production habits.
            </h2>
            <p className="mt-5 text-[16px] leading-[1.7] text-ink-soft">
              Most model APIs stop at an endpoint. QrioSera Platform gives you the whole loop: keys, limits, logs, a
              playground, and documentation that matches the code.
            </p>
          </div>

          <div className="mt-12 grid gap-px overflow-hidden rounded-2xl border border-line bg-line sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f) => (
              <div key={f.title} className="group flex flex-col bg-white p-6 transition hover:bg-[#fdfcf9] sm:p-7">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-line bg-paper text-ink transition group-hover:border-accent/25 group-hover:bg-accent-soft group-hover:text-accent">
                  <f.icon className="h-[18px] w-[18px]" aria-hidden="true" />
                </span>
                <h3 className="mt-5 text-[16px] font-semibold tracking-[-0.015em] text-ink">{f.title}</h3>
                <p className="mt-2 flex-1 text-[14px] leading-[1.68] text-muted">{f.body}</p>
                {f.link ? (
                  <Link
                    href={f.link.href}
                    className="mt-5 inline-flex items-center gap-1 text-[13px] font-medium text-accent-deep transition hover:gap-1.5 hover:text-accent"
                  >
                    {f.link.label}
                    <ArrowRight className="h-3 w-3" aria-hidden="true" />
                  </Link>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ───────────────────────────── API showcase ───────────────────────────── */}
      <section id="api" className="relative scroll-mt-24 overflow-hidden bg-night py-20 text-night-text sm:py-28">
        <div
          className="pointer-events-none absolute inset-0 bg-night-linegrid opacity-60 [mask-image:radial-gradient(ellipse_80%_70%_at_70%_30%,black,transparent)]"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -bottom-36 -left-24 h-[440px] w-[440px] rounded-full bg-accent/25 blur-[130px]"
          aria-hidden="true"
        />
        <div className="wrap relative grid gap-12 lg:grid-cols-[0.82fr_1.18fr] lg:items-center lg:gap-16">
          <div>
            <p className="font-mono text-[11px] tracking-[0.16em] text-night-blue uppercase">The API</p>
            <h2 className="mt-4 font-serif text-[36px] leading-[1.08] tracking-[-0.025em] text-white sm:text-[44px]">
              One endpoint.
              <br />
              Predictable JSON.
            </h2>
            <p className="mt-5 text-[15.5px] leading-[1.7] text-night-muted">
              Send a first line to{" "}
              <code className="rounded-md border border-white/10 bg-white/5 px-1.5 py-0.5 font-mono text-[0.86em] text-night-text">
                POST /v1/generations
              </code>
              . Get back only what the model wrote, how many tokens it used, and why it stopped.
            </p>

            <dl className="mt-8 space-y-4 border-t border-white/10 pt-7 text-[14px] leading-relaxed">
              <div className="flex flex-col gap-1 sm:flex-row sm:gap-4">
                <dt className="w-32 shrink-0 pt-0.5 font-mono text-[11px] tracking-[0.08em] text-night-blue uppercase">
                  Auth
                </dt>
                <dd className="text-night-muted">
                  Bearer API key in the{" "}
                  <code className="font-mono text-[12.5px] text-night-text">Authorization</code> header
                </dd>
              </div>
              <div className="flex flex-col gap-1 sm:flex-row sm:gap-4">
                <dt className="w-32 shrink-0 pt-0.5 font-mono text-[11px] tracking-[0.08em] text-night-blue uppercase">
                  Parameters
                </dt>
                <dd className="text-night-muted">
                  <code className="font-mono text-[12.5px] text-night-text">prompt</code> (≤ {LIMITS.maxPromptChars}{" "}
                  chars), <code className="font-mono text-[12.5px] text-night-text">max_new_tokens</code> (1–
                  {LIMITS.maxNewTokens}), <code className="font-mono text-[12.5px] text-night-text">temperature</code>{" "}
                  ({LIMITS.minTemperature}–{LIMITS.maxTemperature}),{" "}
                  <code className="font-mono text-[12.5px] text-night-text">top_k</code> (1–{LIMITS.maxTopK})
                </dd>
              </div>
              <div className="flex flex-col gap-1 sm:flex-row sm:gap-4">
                <dt className="w-32 shrink-0 pt-0.5 font-mono text-[11px] tracking-[0.08em] text-night-blue uppercase">
                  Returns
                </dt>
                <dd className="text-night-muted">
                  <code className="font-mono text-[12.5px] text-night-text">text</code> (continuation only),{" "}
                  <code className="font-mono text-[12.5px] text-night-text">finish_reason</code>,{" "}
                  <code className="font-mono text-[12.5px] text-night-text">usage</code>,{" "}
                  <code className="font-mono text-[12.5px] text-night-text">latency_ms</code>
                </dd>
              </div>
              <div className="flex flex-col gap-1 sm:flex-row sm:gap-4">
                <dt className="w-32 shrink-0 pt-0.5 font-mono text-[11px] tracking-[0.08em] text-night-blue uppercase">
                  Limits
                </dt>
                <dd className="text-night-muted">
                  {LIMITS.requestsPerMinute} requests/min per key · {formatNumber(LIMITS.requestsPerDay)} requests per
                  24 h per account · headers on every response
                </dd>
              </div>
            </dl>

            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/docs/generations" className="btn h-10 bg-white px-4 text-ink hover:bg-white/90">
                API reference
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
              <Link
                href="/docs/examples"
                className="btn h-10 border border-white/15 px-4 text-white hover:bg-white/10"
              >
                More examples
              </Link>
            </div>
          </div>

          <CodeTabs tabs={apiTabs} />
        </div>
      </section>

      {/* ───────────────────────────── Model ───────────────────────────── */}
      <section id="model" className="scroll-mt-24 border-b border-line py-20 sm:py-28">
        <div className="wrap">
          <div className="flex flex-wrap items-end justify-between gap-6">
            <div className="max-w-2xl">
              <p className="eyebrow">The model</p>
              <h2 className="mt-4 font-serif text-[36px] leading-[1.08] tracking-[-0.025em] text-ink sm:text-[44px]">
                Small by design. Honest about it.
              </h2>
              <p className="mt-5 text-[16px] leading-[1.7] text-ink-soft">
                QrioSera-1 was built from scratch as a learning project: a clean, readable GPT in PyTorch, trained on
                a single T4 GPU in about half an hour. It won’t write your essay — but it’s very good at the one
                thing it was trained to do.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <a
                href={MODEL.repoUrl}
                target="_blank"
                rel="noreferrer noopener"
                className="btn btn-outline h-9 px-3.5 text-[13px]"
              >
                <GitHubIcon className="h-3.5 w-3.5" />
                Source
                <ArrowUpRight className="h-3 w-3 opacity-60" />
              </a>
              <a
                href={MODEL.weightsUrl}
                target="_blank"
                rel="noreferrer noopener"
                className="btn btn-outline h-9 px-3.5 text-[13px]"
              >
                Weights
                <ArrowUpRight className="h-3 w-3 opacity-60" />
              </a>
            </div>
          </div>

          <div className="mt-12 grid gap-6 lg:grid-cols-[1.04fr_0.96fr]">
            <div className="card overflow-hidden">
              <div className="flex items-center justify-between gap-3 border-b border-line bg-paper-2/50 px-6 py-4">
                <span className="font-mono text-[11px] tracking-[0.14em] text-muted uppercase">Model card</span>
                <span className="pill font-mono text-[10.5px]">qriosera-1 · 30M class</span>
              </div>
              <dl className="divide-y divide-line text-[13.5px]">
                {[
                  ["Architecture", "Decoder-only GPT (pre-norm, GELU, tied embeddings)"],
                  ["Parameters", `${formatNumber(MODEL.params)} (${formatCompact(MODEL.params)})`],
                  ["Layers / heads", `${MODEL.layers} transformer blocks · ${MODEL.heads} attention heads`],
                  ["Embedding dim", String(MODEL.dModel)],
                  ["Context window", `${MODEL.context} tokens`],
                  ["Tokenizer", `Byte-level BPE · ${formatNumber(MODEL.vocab)} tokens · ${formatNumber(MODEL.merges)} merges`],
                  ["Training data", `${formatNumber(MODEL.trainStories)} TinyStories (Eldan & Li, 2023)`],
                  ["Training", `${formatNumber(MODEL.trainSteps)} steps on a ${MODEL.gpu} · ${MODEL.trainTime}`],
                  ["Validation loss", `1.78 (10M variant: 1.94)`],
                  ["License", `${MODEL.license} — weights, code & training script`],
                ].map(([k, v]) => (
                  <div key={k} className="flex flex-col gap-1 px-6 py-3.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-6">
                    <dt className="shrink-0 text-muted">{k}</dt>
                    <dd className="text-right font-mono text-[12px] leading-relaxed text-ink sm:text-right">{v}</dd>
                  </div>
                ))}
              </dl>
            </div>

            <div className="flex flex-col gap-6">
              <div className="card p-6 sm:p-7">
                <h3 className="flex items-center gap-2 text-[15px] font-semibold text-ink">
                  <CheckCircle2 className="h-[18px] w-[18px] text-good" aria-hidden="true" />
                  What it’s good at
                </h3>
                <ul className="mt-4 space-y-2.5 text-[14px] leading-[1.65] text-ink-soft">
                  {[
                    "Continuing the opening of a simple children’s story",
                    "Short, coherent narratives up to the 256-token context",
                    "Cheap experiments, demos and teaching how LLM APIs work",
                    "Running locally — the checkpoint is only ~118 MB on disk",
                  ].map((item) => (
                    <li key={item} className="flex gap-2.5">
                      <Check className="mt-1 h-3.5 w-3.5 shrink-0 text-good" aria-hidden="true" />
                      {item}
                    </li>
                  ))}
                </ul>
              </div>

              <div className="card p-6 sm:p-7">
                <h3 className="flex items-center gap-2 text-[15px] font-semibold text-ink">
                  <Ban className="h-[17px] w-[17px] text-muted" aria-hidden="true" />
                  What it isn’t
                </h3>
                <ul className="mt-4 space-y-2.5 text-[14px] leading-[1.65] text-ink-soft">
                  {[
                    "Not a chat assistant — it continues text, it doesn’t follow instructions",
                    "No world knowledge, facts, math or code generation",
                    "No memory beyond the 256-token window",
                    "No streaming or function calling (yet)",
                  ].map((item) => (
                    <li key={item} className="flex gap-2.5">
                      <span className="mt-[9px] h-1 w-1.5 shrink-0 rounded-full bg-muted-2" aria-hidden="true" />
                      {item}
                    </li>
                  ))}
                </ul>
              </div>

              <div className="flex items-start gap-3 rounded-2xl border border-line bg-paper-2/60 px-5 py-4 text-[13px] leading-relaxed text-muted">
                <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white text-ink shadow-sm">
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
                <p>
                  Read the full <Link href="/docs/models" className="font-medium text-accent-deep underline decoration-accent/30 underline-offset-2 hover:decoration-accent">model card and limitations</Link>{" "}
                  in the docs, or inspect the{" "}
                  <a
                    href={MODEL.repoUrl}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="font-medium text-accent-deep underline decoration-accent/30 underline-offset-2 hover:decoration-accent"
                  >
                    training code on GitHub
                  </a>
                  .
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ───────────────────────────── Pricing ───────────────────────────── */}
      <section id="pricing" className="scroll-mt-24 border-b border-line bg-paper-2/40 py-20 sm:py-28">
        <div className="wrap">
          <div className="mx-auto max-w-2xl text-center">
            <p className="eyebrow">Pricing</p>
            <h2 className="mt-4 font-serif text-[36px] leading-[1.08] tracking-[-0.025em] text-ink sm:text-[44px]">
              Free while it’s young.
            </h2>
            <p className="mt-5 text-[16px] leading-[1.7] text-ink-soft">
              QrioSera is a solo-built research model running on modest hardware. The beta limits keep it fast and
              available for everyone — and the weights are open if you need more.
            </p>
          </div>

          <div className="mx-auto mt-12 grid max-w-4xl gap-6 lg:grid-cols-2">
            {/* Beta */}
            <div className="card relative flex flex-col p-7 ring-1 ring-ink/[0.04] sm:p-8">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-[15px] font-semibold text-ink">Hosted beta</h3>
                <span className="rounded-full bg-accent-soft px-2.5 py-1 font-mono text-[10.5px] tracking-[0.06em] text-accent-deep uppercase">
                  Open now
                </span>
              </div>
              <div className="mt-6 flex items-baseline gap-2">
                <span className="font-serif text-[58px] leading-none tracking-[-0.03em] text-ink">$0</span>
                <span className="text-[13.5px] text-muted">during beta · no card</span>
              </div>
              <p className="mt-4 text-[14px] leading-[1.65] text-muted">
                Everything you need to build, test and ship a small story feature.
              </p>
              <ul className="mt-6 flex-1 space-y-3 border-t border-line pt-6 text-[14px] text-ink-soft">
                {[
                  `${LIMITS.requestsPerMinute} requests per minute, per API key`,
                  `${formatNumber(LIMITS.requestsPerDay)} requests per rolling 24 hours`,
                  `Up to ${LIMITS.maxNewTokens} new tokens per request`,
                  `${LIMITS.maxActiveKeys} active API keys with instant revocation`,
                  "Playground, usage logs and tokenizer endpoint",
                  "Community support through GitHub issues",
                ].map((item) => (
                  <li key={item} className="flex gap-2.5">
                    <Check className="mt-1 h-4 w-4 shrink-0 text-good" aria-hidden="true" />
                    {item}
                  </li>
                ))}
              </ul>
              <Link href={authenticated ? "/dashboard" : "/signup"} className="btn btn-accent btn-lg mt-8 w-full">
                {authenticated ? "Open your dashboard" : "Create your free account"}
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>

            {/* Self-host */}
            <div className="flex flex-col rounded-2xl border border-line bg-white/55 p-7 sm:p-8">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-[15px] font-semibold text-ink">Self-host QrioSera-1</h3>
                <span className="rounded-full border border-line bg-white px-2.5 py-1 font-mono text-[10.5px] tracking-[0.06em] text-muted uppercase">
                  Apache-2.0
                </span>
              </div>
              <div className="mt-6 flex items-baseline gap-2">
                <span className="font-serif text-[46px] leading-none tracking-[-0.03em] text-ink">Open</span>
                <span className="text-[13.5px] text-muted">weights &amp; code</span>
              </div>
              <p className="mt-4 text-[14px] leading-[1.65] text-muted">
                Run the same checkpoint on your own machine, with no rate limits and no middleman.
              </p>
              <ul className="mt-6 flex-1 space-y-3 border-t border-line pt-6 text-[14px] text-ink-soft">
                {[
                  "29.4M-parameter checkpoint on Hugging Face (~118 MB)",
                  "PyTorch model, BPE tokenizer and training script",
                  "FastAPI inference server as used by this platform",
                  "CPU-friendly — this site’s upstream runs without a GPU",
                  "Modify, embed and redistribute under Apache-2.0",
                  "No platform limits — your hardware sets the pace",
                ].map((item) => (
                  <li key={item} className="flex gap-2.5">
                    <Check className="mt-1 h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
                    {item}
                  </li>
                ))}
              </ul>
              <a
                href={MODEL.repoUrl}
                target="_blank"
                rel="noreferrer noopener"
                className="btn btn-outline btn-lg mt-8 w-full"
              >
                <GitHubIcon className="h-4 w-4" />
                Browse the source
                <ExternalLink className="h-3.5 w-3.5 opacity-50" />
              </a>
            </div>
          </div>

          <p className="mx-auto mt-8 max-w-xl text-center text-[12.5px] leading-relaxed text-muted">
            No trial clock, no surprise bills. If the beta terms ever change, the new limits will be published on this
            page and in the docs first.
          </p>
        </div>
      </section>

      {/* ───────────────────────────── FAQ ───────────────────────────── */}
      <section id="faq" className="scroll-mt-24 border-b border-line py-20 sm:py-28">
        <div className="wrap grid gap-10 lg:grid-cols-[0.72fr_1.28fr] lg:gap-16">
          <div>
            <p className="eyebrow">FAQ</p>
            <h2 className="mt-4 font-serif text-[36px] leading-[1.08] tracking-[-0.025em] text-ink sm:text-[42px]">
              Questions, answered plainly.
            </h2>
            <p className="mt-5 text-[15.5px] leading-[1.7] text-ink-soft">
              Still stuck? Open an issue on{" "}
              <a
                href={MODEL.repoUrl}
                target="_blank"
                rel="noreferrer noopener"
                className="font-medium text-accent-deep underline decoration-accent/30 underline-offset-2 hover:decoration-accent"
              >
                GitHub
              </a>{" "}
              or read the{" "}
              <Link href="/docs" className="font-medium text-accent-deep underline decoration-accent/30 underline-offset-2 hover:decoration-accent">
                docs
              </Link>
              .
            </p>
          </div>

          <div className="divide-y divide-line border-y border-line">
            {FAQS.map((f) => (
              <details key={f.q} className="group py-5">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-[16px] font-medium tracking-[-0.01em] text-ink">
                  {f.q}
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-line bg-white text-muted transition group-open:rotate-45 group-open:border-ink group-open:text-ink">
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                </summary>
                <p className="mt-3 max-w-2xl pr-6 text-[14.5px] leading-[1.75] text-ink-soft">{f.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* ───────────────────────────── Final CTA ───────────────────────────── */}
      <section className="py-16 sm:py-24">
        <div className="wrap">
          <div className="relative overflow-hidden rounded-[32px] bg-night px-6 py-14 text-center text-night-text sm:px-12 sm:py-20">
            <div className="pointer-events-none absolute inset-0 bg-night-dotgrid opacity-60" aria-hidden="true" />
            <div
              className="pointer-events-none absolute -top-32 left-1/2 h-[360px] w-[620px] -translate-x-1/2 rounded-full bg-accent/30 blur-[120px]"
              aria-hidden="true"
            />
            <div className="relative">
              <LogoMark onDark className="mx-auto h-11 w-11" />
              <h2 className="mx-auto mt-6 max-w-2xl font-serif text-[36px] leading-[1.06] tracking-[-0.025em] text-white sm:text-[50px]">
                Your first story is one request away.
              </h2>
              <p className="mx-auto mt-5 max-w-xl text-[15.5px] leading-[1.7] text-night-muted">
                Create a free account, make an API key, and call QrioSera-1 from your app in under a minute.
              </p>
              <div className="mt-8 flex flex-wrap justify-center gap-3">
                <Link href={startHref} className="btn btn-accent btn-lg">
                  {authenticated ? "Open your dashboard" : "Get your API key"}
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link href="/docs" className="btn btn-lg border border-white/15 px-5 text-white hover:bg-white/10">
                  Read the docs
                </Link>
              </div>
              <p className="mt-6 font-mono text-[11.5px] text-night-muted">
                Free during beta · no credit card · {LIMITS.requestsPerMinute} requests/min
              </p>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
