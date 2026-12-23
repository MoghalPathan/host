// Marketing landing page: full-bleed mission hero, numbered capability grid, live demo,
// API showcase, model card, platform panels (status / showcase / changelog), pricing, FAQ and CTA.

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
  Download,
  ExternalLink,
  FileJson,
  FlaskConical,
  Gauge,
  Globe,
  KeyRound,
  Plus,
  Radio,
  RotateCw,
  Sparkles,
  Telescope,
} from "lucide-react";
import { getCurrentUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { getBaseUrl } from "@/lib/site";
import { countTokens } from "@/lib/tokenizer";
import { LIMITS, MODEL, SITE } from "@/lib/model-info";
import { formatCompact, formatDate, formatNumber } from "@/lib/format";
import { listShowcase } from "@/lib/showcase";
import { LiveDemo } from "@/components/landing/LiveDemo";
import { CodeTabs, type CodeTab } from "@/components/CodeTabs";
import { StatusPill } from "@/components/StatusPill";
import { LogoMark } from "@/components/Logo";
import { GitHubIcon } from "@/components/SiteFooter";
import type { ShowcaseItem as ShowcaseView } from "@/lib/dto";

export const metadata: Metadata = {
  title: { absolute: SITE.title },
  description: SITE.description,
  alternates: { canonical: "/" },
};

/* Illustrative sample used in the hero and the response tab — text and token counts are real. */
const DEMO_PROMPT = "One day, a little girl named Mia found a shiny red ball in the garden.";
const DEMO_CONTINUATION =
  ' She was very happy. She showed the ball to her mom. Her mom said, "That\'s a pretty ball, Mia! Let\'s play with it."';

const HERO_STATS = [
  { value: formatCompact(MODEL.params), label: "parameters" },
  { value: "500K", label: "TinyStories" },
  { value: `${MODEL.context}`, label: "token context" },
  { value: "Apache-2.0", label: "open weights" },
];

const FEATURES = [
  {
    icon: KeyRound,
    title: "API keys, handled properly",
    body: "Create up to 10 active keys, copy a secret once at creation, rotate it in place or revoke it instantly. We store only a SHA-256 hash.",
    link: { label: "How authentication works", href: "/docs/authentication" },
  },
  {
    icon: ChartNoAxesColumn,
    title: "Usage you can actually see",
    body: "Requests, output tokens, error rate and latency charted by UTC day, broken down per key, with a request log and one-click CSV export.",
    link: { label: "Open the console", href: "/dashboard/usage" },
  },
  {
    icon: FlaskConical,
    title: "A playground that ships with the API",
    body: "Tune output length, temperature and top-k, run the real model in a focused workspace, continue a story — and publish the best ones.",
    link: { label: "Open the playground", href: "/playground" },
  },
  {
    icon: Gauge,
    title: "Limits that are written down",
    body: "20 requests per minute per key and 2,000 per rolling day on the free beta — sliding windows, clear 429s and Retry-After headers.",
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
    a: "For signed-in API and playground requests we store a 140-character preview with the request log so you can debug your own usage; only you can see it. Prompts from the public landing-page demo are not stored — only counters. Stories reach the public Showcase only when you explicitly publish them, and you can delete them at any time. Prompts are never used to train anything.",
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

function SectionLabel({ index, label }: { index: string; label: string }) {
  return (
    <p className="flex items-center gap-3 font-mono text-[10.5px] tracking-[0.24em] text-muted uppercase">
      <span className="text-white">{index}</span>
      <span className="h-px w-8 bg-white/25" aria-hidden="true" />
      {label}
    </p>
  );
}

export default async function HomePage() {
  const [user, baseUrl] = await Promise.all([getCurrentUser(), getBaseUrl()]);
  const authenticated = Boolean(user);

  let featured: ShowcaseView[] = [];
  try {
    const db = await getDb();
    featured = await listShowcase(db, null, 2);
  } catch {
    featured = [];
  }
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
      {/* ───────────────────────────── 00 · Hero ───────────────────────────── */}
      <section className="relative -mt-16 flex min-h-screen flex-col overflow-hidden border-b border-white/10 bg-black">
        <div className="pointer-events-none absolute inset-0 bg-stars opacity-80" aria-hidden="true" />
        <div
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_60%_50%_at_75%_20%,rgba(90,130,220,0.16),transparent_70%)]"
          aria-hidden="true"
        />
        <div className="pointer-events-none absolute inset-0 qs-rings opacity-40" aria-hidden="true" />
        <div className="qs-horizon" aria-hidden="true" />
        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 h-56 bg-gradient-to-t from-black via-black/70 to-transparent"
          aria-hidden="true"
        />

        <div className="wrap relative flex flex-1 flex-col justify-end pt-32 pb-10 sm:pt-40 sm:pb-14">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 font-mono text-[10.5px] tracking-[0.22em] text-white/55 uppercase">
            <span className="inline-flex items-center gap-2 text-white">
              <span className="h-1.5 w-1.5 animate-soft-pulse rounded-full bg-good" aria-hidden="true" />
              Mission 001 · QrioSera-1
            </span>
            <span className="hidden h-3 w-px bg-white/20 sm:inline-block" aria-hidden="true" />
            <StatusPill tone="dark" />
          </div>

          <h1 className="mt-8 max-w-[1180px] font-display text-[clamp(3.2rem,10.5vw,9.2rem)] leading-[0.84] font-semibold tracking-[0.005em] text-white uppercase">
            A small language
            <br />
            model.
            <span className="block text-white/60">Now with an API.</span>
          </h1>

          <div className="mt-9 flex flex-col gap-7 lg:flex-row lg:items-end lg:justify-between">
            <p className="max-w-xl text-[15.5px] leading-[1.7] text-white/70 sm:text-[17px]">
              QrioSera-1 is a {formatCompact(MODEL.params)}-parameter GPT trained from scratch on 500,000 TinyStories.
              Give it the first line of a story — from your app, with keys, limits, logs and a playground already wired
              in.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <Link href={startHref} className="btn btn-primary btn-lg">
                {authenticated ? "Open your dashboard" : "Get your API key"}
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link href="/playground" className="btn btn-outline btn-lg">
                Try the playground
              </Link>
              <Link
                href="/docs"
                className="group inline-flex items-center gap-1.5 px-2 py-2 text-[11px] font-semibold tracking-[0.2em] text-white/70 uppercase transition hover:text-white"
              >
                Read the docs
                <ArrowRight className="h-3.5 w-3.5 transition group-hover:translate-x-0.5" />
              </Link>
            </div>
          </div>
        </div>

        {/* Hero telemetry strip */}
        <div className="relative border-t border-white/10 bg-black/50 backdrop-blur-sm">
          <div className="wrap grid grid-cols-2 gap-x-4 gap-y-6 py-6 sm:grid-cols-4">
            {HERO_STATS.map((s) => (
              <div key={s.label}>
                <p className="font-display text-[34px] leading-none font-semibold tracking-[0.01em] text-white tabular-nums">
                  {s.value}
                </p>
                <p className="mt-2 font-mono text-[10px] tracking-[0.22em] text-white/65 uppercase">{s.label}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ───────────────────────────── 01 · Capabilities ───────────────────────────── */}
      <section id="features" className="relative scroll-mt-24 border-b border-white/10 py-20 sm:py-28">
        <div className="wrap">
          <div className="grid gap-8 lg:grid-cols-[0.9fr_1.1fr] lg:items-end">
            <div>
              <SectionLabel index="01" label="Capabilities" />
              <h2 className="mt-5 font-display text-[clamp(2.4rem,5.2vw,4.6rem)] leading-[0.9] font-semibold tracking-[0.005em] text-ink uppercase">
                From first request
                <br />
                to production habits.
              </h2>
            </div>
            <p className="max-w-xl text-[15.5px] leading-[1.75] text-ink-soft lg:pb-1">
              Most model APIs stop at an endpoint. QrioSera Platform gives you the whole loop: keys, limits, logs, a
              playground, a public showcase and documentation that matches the code.
            </p>
          </div>

          <div className="mt-12 grid gap-px border border-white/10 bg-white/10 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f, i) => (
              <div key={f.title} className="group flex flex-col bg-paper p-6 transition hover:bg-panel-2 sm:p-8">
                <div className="flex items-center justify-between">
                  <f.icon className="h-5 w-5 text-white/70 transition group-hover:text-white" aria-hidden="true" />
                  <span className="font-mono text-[10px] tracking-[0.22em] text-white/55">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                </div>
                <h3 className="mt-8 font-display text-[24px] leading-[1.0] font-semibold tracking-[0.015em] text-ink uppercase">
                  {f.title}
                </h3>
                <p className="mt-3 flex-1 text-[14px] leading-[1.7] text-muted">{f.body}</p>
                {f.link ? (
                  <Link
                    href={f.link.href}
                    className="mt-6 inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.16em] text-white/80 uppercase transition hover:gap-2.5 hover:text-white"
                  >
                    {f.link.label}
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ───────────────────────────── 02 · Live demo ───────────────────────────── */}
      <section id="demo" className="relative scroll-mt-24 overflow-hidden border-b border-white/10 py-20 sm:py-28">
        <div
          className="pointer-events-none absolute -top-40 right-[-10%] h-[420px] w-[520px] rounded-full bg-accent/10 blur-[130px]"
          aria-hidden="true"
        />
        <div className="wrap relative grid gap-12 lg:grid-cols-[0.72fr_1.28fr] lg:items-start lg:gap-16">
          <div className="lg:sticky lg:top-28">
            <SectionLabel index="02" label="Live demo" />
            <h2 className="mt-5 font-display text-[clamp(2.4rem,4.6vw,4rem)] leading-[0.9] font-semibold tracking-[0.005em] text-ink uppercase">
              Give it a first line.
              <br />
              <span className="text-white/60">It writes the rest.</span>
            </h2>
            <p className="mt-5 text-[15.5px] leading-[1.75] text-ink-soft">
              This is the real QrioSera-1, not a recording. It runs on a small CPU server, so give it a few seconds —
              longer stories take longer.
            </p>
            <ul className="mt-7 space-y-3.5 border-t border-white/10 pt-6 text-[14px] leading-relaxed text-ink-soft">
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
                  <strong className="font-medium text-ink">Nothing is scripted.</strong> Every generation is computed on
                  the spot.
                </span>
              </li>
            </ul>
            <div className="mt-8">
              <Link href={authenticated ? "/playground" : "/signup?next=/playground"} className="btn btn-outline">
                Open the full playground
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
              <p className="mt-3 max-w-xs text-[12.5px] leading-relaxed text-muted">
                Signed in, the playground unlocks every parameter, higher limits, saved usage history and publishing to
                the Showcase.
              </p>
            </div>
          </div>

          <LiveDemo authenticated={authenticated} />
        </div>
      </section>

      {/* ───────────────────────────── 03 · The API ───────────────────────────── */}
      <section id="api" className="relative scroll-mt-24 overflow-hidden border-b border-white/10 bg-[#07080a] py-20 sm:py-28">
        <div
          className="pointer-events-none absolute inset-0 bg-linegrid opacity-40 [mask-image:radial-gradient(ellipse_70%_60%_at_70%_30%,black,transparent)]"
          aria-hidden="true"
        />
        <div className="wrap relative grid gap-12 lg:grid-cols-[0.82fr_1.18fr] lg:items-center lg:gap-16">
          <div>
            <SectionLabel index="03" label="The API" />
            <h2 className="mt-5 font-display text-[clamp(2.4rem,4.6vw,4rem)] leading-[0.9] font-semibold tracking-[0.005em] text-white uppercase">
              One endpoint.
              <br />
              <span className="text-white/60">Predictable JSON.</span>
            </h2>
            <p className="mt-5 text-[15px] leading-[1.75] text-white/65">
              Send a first line to{" "}
              <code className="rounded-[2px] border border-white/10 bg-white/[0.05] px-1.5 py-0.5 font-mono text-[0.86em] text-white">
                POST /v1/generations
              </code>
              . Get back only what the model wrote, how many tokens it used, and why it stopped.
            </p>

            <dl className="mt-8 space-y-4 border-t border-white/10 pt-7 text-[14px] leading-relaxed">
              <div className="flex flex-col gap-1 sm:flex-row sm:gap-4">
                <dt className="w-32 shrink-0 pt-0.5 font-mono text-[10.5px] tracking-[0.18em] text-white/65 uppercase">
                  Auth
                </dt>
                <dd className="text-white/65">
                  Bearer API key in the <code className="font-mono text-[12.5px] text-white">Authorization</code> header
                </dd>
              </div>
              <div className="flex flex-col gap-1 sm:flex-row sm:gap-4">
                <dt className="w-32 shrink-0 pt-0.5 font-mono text-[10.5px] tracking-[0.18em] text-white/65 uppercase">
                  Parameters
                </dt>
                <dd className="text-white/65">
                  <code className="font-mono text-[12.5px] text-white">prompt</code> (≤ {LIMITS.maxPromptChars} chars),{" "}
                  <code className="font-mono text-[12.5px] text-white">max_new_tokens</code> (1–{LIMITS.maxNewTokens}),{" "}
                  <code className="font-mono text-[12.5px] text-white">temperature</code> ({LIMITS.minTemperature}–
                  {LIMITS.maxTemperature}), <code className="font-mono text-[12.5px] text-white">top_k</code> (1–
                  {LIMITS.maxTopK})
                </dd>
              </div>
              <div className="flex flex-col gap-1 sm:flex-row sm:gap-4">
                <dt className="w-32 shrink-0 pt-0.5 font-mono text-[10.5px] tracking-[0.18em] text-white/65 uppercase">
                  Returns
                </dt>
                <dd className="text-white/65">
                  <code className="font-mono text-[12.5px] text-white">text</code> (continuation only),{" "}
                  <code className="font-mono text-[12.5px] text-white">finish_reason</code>,{" "}
                  <code className="font-mono text-[12.5px] text-white">usage</code>,{" "}
                  <code className="font-mono text-[12.5px] text-white">latency_ms</code>
                </dd>
              </div>
              <div className="flex flex-col gap-1 sm:flex-row sm:gap-4">
                <dt className="w-32 shrink-0 pt-0.5 font-mono text-[10.5px] tracking-[0.18em] text-white/65 uppercase">
                  Limits
                </dt>
                <dd className="text-white/65">
                  {LIMITS.requestsPerMinute} requests/min per key · {formatNumber(LIMITS.requestsPerDay)} requests per
                  24 h per account · headers on every response
                </dd>
              </div>
            </dl>

            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/docs/generations" className="btn btn-primary h-10 px-4">
                API reference
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
              <Link href="/docs/examples" className="btn btn-outline h-10 px-4">
                More examples
              </Link>
            </div>
          </div>

          <CodeTabs tabs={apiTabs} />
        </div>
      </section>

      {/* ───────────────────────────── 04 · The model ───────────────────────────── */}
      <section id="model" className="scroll-mt-24 border-b border-white/10 py-20 sm:py-28">
        <div className="wrap">
          <div className="grid gap-8 lg:grid-cols-[0.9fr_1.1fr] lg:items-end">
            <div>
              <SectionLabel index="04" label="The model" />
              <h2 className="mt-5 font-display text-[clamp(2.4rem,5vw,4.2rem)] leading-[0.9] font-semibold tracking-[0.005em] text-ink uppercase">
                Small by design.
                <br />
                <span className="text-white/60">Honest about it.</span>
              </h2>
            </div>
            <div>
              <p className="max-w-xl text-[15.5px] leading-[1.75] text-ink-soft">
                QrioSera-1 was built from scratch as a learning project: a clean, readable GPT in PyTorch, trained on a
                single T4 GPU in about half an hour. It won’t write your essay — but it’s very good at the one thing it
                was trained to do.
              </p>
              <div className="mt-5 flex flex-wrap items-center gap-2">
                <a href={MODEL.repoUrl} target="_blank" rel="noreferrer noopener" className="btn btn-outline btn-sm h-9 px-3.5">
                  <GitHubIcon className="h-3.5 w-3.5" />
                  Source
                  <ArrowUpRight className="h-3 w-3 opacity-60" />
                </a>
                <a href={MODEL.weightsUrl} target="_blank" rel="noreferrer noopener" className="btn btn-outline btn-sm h-9 px-3.5">
                  Weights
                  <ArrowUpRight className="h-3 w-3 opacity-60" />
                </a>
              </div>
            </div>
          </div>

          <div className="mt-12 grid gap-6 lg:grid-cols-[1.04fr_0.96fr]">
            <div className="card overflow-hidden">
              <div className="flex items-center justify-between gap-3 border-b border-line bg-white/[0.02] px-6 py-4">
                <span className="font-mono text-[10.5px] tracking-[0.2em] text-muted uppercase">Model card</span>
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
                  <div
                    key={k}
                    className="flex flex-col gap-1 px-6 py-3.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-6"
                  >
                    <dt className="shrink-0 font-mono text-[10.5px] tracking-[0.14em] text-muted uppercase">{k}</dt>
                    <dd className="font-mono text-[12px] leading-relaxed text-ink sm:text-right">{v}</dd>
                  </div>
                ))}
              </dl>
            </div>

            <div className="flex flex-col gap-6">
              <div className="card p-6 sm:p-7">
                <h3 className="flex items-center gap-2.5 font-display text-[21px] leading-none font-semibold tracking-[0.02em] text-ink uppercase">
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
                <h3 className="flex items-center gap-2.5 font-display text-[21px] leading-none font-semibold tracking-[0.02em] text-ink uppercase">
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
                      <span className="mt-[9px] h-1 w-1.5 shrink-0 bg-muted-2" aria-hidden="true" />
                      {item}
                    </li>
                  ))}
                </ul>
              </div>

              <div className="flex items-start gap-3 border border-line bg-panel px-5 py-4 text-[13px] leading-relaxed text-muted">
                <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-white/70" aria-hidden="true" />
                <p>
                  Read the full{" "}
                  <Link
                    href="/docs/models"
                    className="font-medium text-white underline decoration-white/30 underline-offset-4 hover:decoration-white"
                  >
                    model card and limitations
                  </Link>{" "}
                  in the docs, or inspect the{" "}
                  <a
                    href={MODEL.repoUrl}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="font-medium text-white underline decoration-white/30 underline-offset-4 hover:decoration-white"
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

      {/* ───────────────────────────── 05 · Mission Control, Showcase, Changelog ───────────────────────────── */}
      <section id="platform" className="scroll-mt-24 border-b border-white/10 bg-paper-2/40 py-20 sm:py-28">
        <div className="wrap">
          <div className="grid gap-8 lg:grid-cols-[0.9fr_1.1fr] lg:items-end">
            <div>
              <SectionLabel index="05" label="Mission control" />
              <h2 className="mt-5 font-display text-[clamp(2.4rem,5vw,4.2rem)] leading-[0.9] font-semibold tracking-[0.005em] text-ink uppercase">
                Watch it fly.
                <br />
                <span className="text-white/60">In the open.</span>
              </h2>
            </div>
            <p className="max-w-xl text-[15.5px] leading-[1.75] text-ink-soft">
              Live platform telemetry, stories the community chose to publish, and a plain-language record of what
              shipped — all one click from here.
            </p>
          </div>

          <div className="mt-12 grid gap-6 lg:grid-cols-3">
            <Link
              href="/status"
              className="group relative flex flex-col overflow-hidden border border-white/10 bg-paper p-6 transition hover:border-white/30 sm:p-7"
            >
              <div className="flex items-center justify-between">
                <Radio className="h-5 w-5 text-good" aria-hidden="true" />
                <span className="font-mono text-[10px] tracking-[0.2em] text-white/60 uppercase">Live</span>
              </div>
              <h3 className="mt-8 font-display text-[28px] leading-[0.95] font-semibold tracking-[0.015em] text-ink uppercase">
                Mission Control
              </h3>
              <p className="mt-3 flex-1 text-[13.5px] leading-[1.7] text-muted">
                Upstream model-server health, platform service checks and real aggregate usage counters — refreshed
                every time you load the page.
              </p>
              <StatusPill className="mt-6" showLatency />
              <span className="mt-5 inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.16em] text-white/80 uppercase group-hover:text-white">
                Open status
                <ArrowRight className="h-3.5 w-3.5 transition group-hover:translate-x-0.5" aria-hidden="true" />
              </span>
            </Link>

            <Link
              href="/showcase"
              className="group relative flex flex-col overflow-hidden border border-white/10 bg-paper p-6 transition hover:border-white/30 sm:p-7"
            >
              <div className="flex items-center justify-between">
                <Telescope className="h-5 w-5 text-white/70" aria-hidden="true" />
                <span className="font-mono text-[10px] tracking-[0.2em] text-white/60 uppercase">
                  {featured.length > 0 ? `${featured.length}+ published` : "Opt-in"}
                </span>
              </div>
              <h3 className="mt-8 font-display text-[28px] leading-[0.95] font-semibold tracking-[0.015em] text-ink uppercase">
                Showcase
              </h3>
              {featured.length > 0 ? (
                <ul className="mt-4 flex-1 space-y-4">
                  {featured.map((item) => (
                    <li key={item.id} className="border-l-2 border-white/15 pl-3.5">
                      <p className="truncate font-display text-[18px] leading-none font-semibold tracking-[0.02em] text-ink uppercase">
                        {item.title}
                      </p>
                      <p className="mt-1.5 line-clamp-2 text-[12.5px] leading-relaxed text-muted">
                        {item.prompt}
                        <span className="text-ink-soft">{item.continuation}</span>
                      </p>
                      <p className="mt-1.5 font-mono text-[10px] tracking-[0.12em] text-white/60 uppercase">
                        {item.author_name}
                        {item.official ? " · Official example" : ""} · {formatDate(item.created_at)}
                      </p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-3 flex-1 text-[13.5px] leading-[1.7] text-muted">
                  Official examples and community stories published on purpose from the playground. Nothing is shared
                  unless you press publish — and you can remove your own stories anytime.
                </p>
              )}
              <span className="mt-5 inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.16em] text-white/80 uppercase group-hover:text-white">
                Browse the showcase
                <ArrowRight className="h-3.5 w-3.5 transition group-hover:translate-x-0.5" aria-hidden="true" />
              </span>
            </Link>

            <Link
              href="/changelog"
              className="group relative flex flex-col overflow-hidden border border-white/10 bg-paper p-6 transition hover:border-white/30 sm:p-7"
            >
              <div className="flex items-center justify-between">
                <Globe className="h-5 w-5 text-white/70" aria-hidden="true" />
                <span className="font-mono text-[10px] tracking-[0.2em] text-white/60 uppercase">Releases</span>
              </div>
              <h3 className="mt-8 font-display text-[28px] leading-[0.95] font-semibold tracking-[0.015em] text-ink uppercase">
                Changelog
              </h3>
              <p className="mt-3 flex-1 text-[13.5px] leading-[1.7] text-muted">
                Every shipped change in plain language: the new mission-control design, showcase publishing, key
                rotation, account settings, CSV export and command-palette search.
              </p>
              <div className="mt-6 flex flex-wrap gap-1.5">
                {["v0.2", "Showcase", "Rotate keys", "CSV export"].map((tag) => (
                  <span
                    key={tag}
                    className="rounded-[2px] border border-white/10 bg-white/[0.03] px-2 py-0.5 font-mono text-[10px] text-white/50"
                  >
                    {tag}
                  </span>
                ))}
              </div>
              <span className="mt-5 inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.16em] text-white/80 uppercase group-hover:text-white">
                Read the changelog
                <ArrowRight className="h-3.5 w-3.5 transition group-hover:translate-x-0.5" aria-hidden="true" />
              </span>
            </Link>
          </div>

          <div className="mt-6 grid gap-px border border-white/10 bg-white/10 sm:grid-cols-3">
            {[
              { icon: RotateCw, title: "Rotate keys in place", body: "New secret, same key id — old secret dies instantly." },
              { icon: Download, title: "Export usage as CSV", body: "Up to 5,000 request-log rows for 7, 14, 30 or 90 days." },
              { icon: KeyRound, title: "Account settings", body: "Change your name or password, or delete your account and data." },
            ].map((item) => (
              <div key={item.title} className="flex items-start gap-3 bg-paper px-5 py-4">
                <item.icon className="mt-0.5 h-4 w-4 shrink-0 text-white/60" aria-hidden="true" />
                <div>
                  <p className="font-display text-[17px] leading-none font-semibold tracking-[0.03em] text-ink uppercase">
                    {item.title}
                  </p>
                  <p className="mt-1.5 text-[12.5px] leading-relaxed text-muted">{item.body}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ───────────────────────────── 06 · Pricing ───────────────────────────── */}
      <section id="pricing" className="scroll-mt-24 border-b border-white/10 py-20 sm:py-28">
        <div className="wrap">
          <div className="mx-auto max-w-2xl text-center">
            <p className="flex items-center justify-center gap-3 font-mono text-[10.5px] tracking-[0.24em] text-muted uppercase">
              <span className="text-white">06</span>
              <span className="h-px w-8 bg-white/25" aria-hidden="true" />
              Pricing
            </p>
            <h2 className="mt-5 font-display text-[clamp(2.4rem,5vw,4.2rem)] leading-[0.9] font-semibold tracking-[0.005em] text-ink uppercase">
              Free while it’s young.
            </h2>
            <p className="mt-5 text-[15.5px] leading-[1.75] text-ink-soft">
              QrioSera is a solo-built research model running on modest hardware. The beta limits keep it fast and
              available for everyone — and the weights are open if you need more.
            </p>
          </div>

          <div className="mx-auto mt-12 grid max-w-4xl gap-6 lg:grid-cols-2">
            {/* Beta */}
            <div className="card relative flex flex-col border-white/25 p-7 sm:p-8">
              <div className="flex items-center justify-between gap-3">
                <h3 className="font-mono text-[11px] tracking-[0.2em] text-ink uppercase">Hosted beta</h3>
                <span className="rounded-[2px] bg-white px-2.5 py-1 font-mono text-[10px] tracking-[0.1em] text-black uppercase">
                  Open now
                </span>
              </div>
              <div className="mt-6 flex items-baseline gap-3">
                <span className="font-display text-[76px] leading-[0.8] font-semibold tracking-[0.01em] text-ink">$0</span>
                <span className="text-[13px] text-muted">during beta · no card</span>
              </div>
              <p className="mt-4 text-[14px] leading-[1.65] text-muted">
                Everything you need to build, test and ship a small story feature.
              </p>
              <ul className="mt-6 flex-1 space-y-3 border-t border-line pt-6 text-[14px] text-ink-soft">
                {[
                  `${LIMITS.requestsPerMinute} requests per minute, per API key`,
                  `${formatNumber(LIMITS.requestsPerDay)} requests per rolling 24 hours`,
                  `Up to ${LIMITS.maxNewTokens} new tokens per request`,
                  `${LIMITS.maxActiveKeys} active API keys with rotation and instant revocation`,
                  "Playground, usage logs, CSV export and tokenizer endpoint",
                  "Community support through GitHub issues",
                ].map((item) => (
                  <li key={item} className="flex gap-2.5">
                    <Check className="mt-1 h-4 w-4 shrink-0 text-good" aria-hidden="true" />
                    {item}
                  </li>
                ))}
              </ul>
              <Link href={authenticated ? "/dashboard" : "/signup"} className="btn btn-primary btn-lg mt-8 w-full">
                {authenticated ? "Open your dashboard" : "Create your free account"}
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>

            {/* Self-host */}
            <div className="flex flex-col border border-white/10 bg-panel p-7 sm:p-8">
              <div className="flex items-center justify-between gap-3">
                <h3 className="font-mono text-[11px] tracking-[0.2em] text-ink uppercase">Self-host QrioSera-1</h3>
                <span className="rounded-[2px] border border-white/15 px-2.5 py-1 font-mono text-[10px] tracking-[0.1em] text-muted uppercase">
                  Apache-2.0
                </span>
              </div>
              <div className="mt-6 flex items-baseline gap-3">
                <span className="font-display text-[58px] leading-[0.8] font-semibold tracking-[0.01em] text-ink uppercase">
                  Open
                </span>
                <span className="text-[13px] text-muted">weights &amp; code</span>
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
              <a href={MODEL.repoUrl} target="_blank" rel="noreferrer noopener" className="btn btn-outline btn-lg mt-8 w-full">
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

      {/* ───────────────────────────── 07 · FAQ ───────────────────────────── */}
      <section id="faq" className="scroll-mt-24 border-b border-white/10 py-20 sm:py-28">
        <div className="wrap grid gap-10 lg:grid-cols-[0.72fr_1.28fr] lg:gap-16">
          <div>
            <SectionLabel index="07" label="FAQ" />
            <h2 className="mt-5 font-display text-[clamp(2.4rem,4.4vw,3.8rem)] leading-[0.9] font-semibold tracking-[0.005em] text-ink uppercase">
              Questions,
              <br />
              answered plainly.
            </h2>
            <p className="mt-5 text-[15px] leading-[1.75] text-ink-soft">
              Still stuck? Open an issue on{" "}
              <a
                href={MODEL.repoUrl}
                target="_blank"
                rel="noreferrer noopener"
                className="font-medium text-white underline decoration-white/30 underline-offset-4 hover:decoration-white"
              >
                GitHub
              </a>{" "}
              or read the{" "}
              <Link
                href="/docs"
                className="font-medium text-white underline decoration-white/30 underline-offset-4 hover:decoration-white"
              >
                docs
              </Link>
              .
            </p>
          </div>

          <div className="divide-y divide-line border-y border-line">
            {FAQS.map((f) => (
              <details key={f.q} className="group py-5">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-[16px] font-medium tracking-[-0.005em] text-ink">
                  {f.q}
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[2px] border border-white/15 text-muted transition group-open:rotate-45 group-open:border-white group-open:text-white">
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                </summary>
                <p className="mt-3 max-w-2xl pr-6 text-[14.5px] leading-[1.75] text-muted">{f.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* ───────────────────────────── Final CTA ───────────────────────────── */}
      <section className="relative flex min-h-[78vh] items-end overflow-hidden bg-black">
        <div className="pointer-events-none absolute inset-0 bg-stars opacity-70" aria-hidden="true" />
        <div className="pointer-events-none absolute inset-0 qs-rings opacity-30" aria-hidden="true" />
        <div className="qs-horizon" aria-hidden="true" />
        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 h-64 bg-gradient-to-t from-black via-black/60 to-transparent"
          aria-hidden="true"
        />
        <div className="wrap relative w-full pt-24 pb-16 sm:pb-20">
          <LogoMark onDark className="h-10 w-10" />
          <h2 className="mt-7 max-w-4xl font-display text-[clamp(2.8rem,7vw,6rem)] leading-[0.86] font-semibold tracking-[0.005em] text-white uppercase">
            Your first story is
            <br />
            one request away.
          </h2>
          <div className="mt-8 flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap gap-3">
              <Link href={startHref} className="btn btn-primary btn-lg">
                {authenticated ? "Open your dashboard" : "Get your API key"}
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link href="/docs" className="btn btn-outline btn-lg">
                Read the docs
              </Link>
            </div>
            <p className="font-mono text-[10.5px] tracking-[0.2em] text-white/65 uppercase">
              Free during beta · no credit card · {LIMITS.requestsPerMinute} requests/min
            </p>
          </div>
        </div>
      </section>
    </>
  );
}
