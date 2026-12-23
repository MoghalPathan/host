// Model page: the QrioSera-1 model card joined to the live training repository and the
// inference server that this platform fronts. Repository data comes from the GitHub API and
// degrades to the static model facts when that API is unavailable.

import type { Metadata } from "next";
import Link from "next/link";
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  Boxes,
  Clock,
  Cpu,
  Database,
  File,
  Folder,
  GitBranch,
  GitFork,
  Scale,
  Star,
  Terminal,
} from "lucide-react";
import { checkUpstreamHealth } from "@/lib/gateway";
import { getRepoSnapshot, repoUrl, TRAINING_REPO } from "@/lib/github";
import { formatLatency, formatNumber, formatRelativeTime } from "@/lib/format";
import { LIMITS, MODEL, SITE } from "@/lib/model-info";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Model & training repository",
  description:
    "QrioSera-1 in the open: architecture, tokenizer, training pipeline and the live GitHub repository where the model is built, plus the inference server that powers the platform API.",
};

const FACTS: Array<{ label: string; value: string }> = [
  { label: "Parameters", value: "29.4M" },
  { label: "Layers", value: String(MODEL.layers) },
  { label: "Model width", value: String(MODEL.dModel) },
  { label: "Context", value: `${MODEL.context} tok` },
  { label: "Vocabulary", value: `${formatNumber(MODEL.vocab)}` },
  { label: "Validation loss", value: MODEL.valLoss.toFixed(2) },
];

const PIPELINE: Array<{ step: string; title: string; body: string; path: string }> = [
  {
    step: "01",
    title: "Prepare the corpus",
    body: "Stream TinyStories, clean it and hold out a validation split. 500,000 stories were used for the 30M run.",
    path: "qriosera/data.py",
  },
  {
    step: "02",
    title: "Train the tokenizer",
    body: "Byte-level BPE with an 8,000-token vocabulary and 7,742 merges, so prompt and completion counts are exact.",
    path: "qriosera/tokenizer.py",
  },
  {
    step: "03",
    title: "Define the transformer",
    body: "A decoder-only GPT with 8 layers, 8 heads and 512-wide residual stream, written from scratch in PyTorch.",
    path: "qriosera/model.py",
  },
  {
    step: "04",
    title: "Pretrain",
    body: "AdamW with cosine decay, mixed precision and resumable checkpoints for 5,000 steps on a Colab T4.",
    path: "scripts/train.py",
  },
  {
    step: "05",
    title: "Sample",
    body: "Temperature and top-k sampling with an EOS stop, wrapped by the FastAPI inference server.",
    path: "qriosera/generate.py",
  },
  {
    step: "06",
    title: "Serve",
    body: "POST /generate and GET /health on the model host; this platform proxies them, adds keys and logs usage.",
    path: "serve/app.py",
  },
];

function RepoStat({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof Star;
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-center gap-2.5 border-t border-line px-4 py-3 first:border-t-0 sm:border-t-0 sm:border-l sm:first:border-l-0 sm:first:pl-0">
      <Icon className="h-3.5 w-3.5 shrink-0 text-muted" aria-hidden="true" />
      <div className="min-w-0">
        <p className="font-mono text-[9.5px] tracking-[0.18em] text-muted-2 uppercase">{label}</p>
        <p className="truncate font-mono text-[13px] text-ink tabular-nums">{value}</p>
      </div>
    </div>
  );
}

export default async function ModelPage() {
  const [repo, health] = await Promise.all([getRepoSnapshot(TRAINING_REPO, 8), checkUpstreamHealth()]);
  const overview = repo.overview;
  const latest = repo.commits[0] ?? null;
  const sizeMb = overview ? Math.max(0.1, overview.sizeKb / 1024) : null;
  const upstreamOk = health.ok;

  return (
    <div className="relative overflow-hidden">
      <div className="pointer-events-none absolute inset-0 bg-stars opacity-35" aria-hidden="true" />
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-[520px] bg-[radial-gradient(ellipse_65%_60%_at_20%_0%,rgba(90,130,220,0.16),transparent_70%)]"
        aria-hidden="true"
      />

      <div className="wrap relative py-14 sm:py-20">
        <header className="border-b border-white/10 pb-10">
          <p className="eyebrow">Model · {MODEL.name}</p>
          <h1 className="mt-4 max-w-4xl font-serif text-[clamp(2.8rem,7.5vw,6rem)] leading-[0.84] tracking-[0.005em] text-ink uppercase">
            Built in the open.
          </h1>
          <p className="mt-6 max-w-2xl text-[16px] leading-[1.75] text-ink-soft">
            QrioSera-1 is a 29.4M-parameter story model written and trained from scratch. The training code, tokenizer
            and weights are public — this page reads the repository live, then shows the exact server the platform
            calls.
          </p>
          <div className="mt-7 flex flex-wrap items-center gap-2.5">
            <a href={repoUrl(TRAINING_REPO)} target="_blank" rel="noreferrer noopener" className="btn btn-primary h-10 px-4">
              <GitBranch className="h-3.5 w-3.5" aria-hidden="true" />
              Training repository
              <ArrowUpRight className="h-3.5 w-3.5 opacity-70" aria-hidden="true" />
            </a>
            <a href={MODEL.weightsUrl} target="_blank" rel="noreferrer noopener" className="btn btn-outline h-10 px-4">
              Weights on Hugging Face
              <ArrowUpRight className="h-3.5 w-3.5 opacity-70" aria-hidden="true" />
            </a>
            <Link href="/docs/models" className="btn btn-ghost h-10 px-3">
              Model card
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
            <Link href="/docs/training" className="btn btn-ghost h-10 px-3">
              Train it yourself
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </header>

        <dl className="mt-10 grid grid-cols-2 gap-px overflow-hidden rounded-[2px] border border-line bg-line sm:grid-cols-3 lg:grid-cols-6">
          {FACTS.map((fact) => (
            <div key={fact.label} className="bg-paper px-4 py-5">
              <dt className="font-mono text-[9.5px] tracking-[0.2em] text-muted-2 uppercase">{fact.label}</dt>
              <dd className="mt-2 font-display text-[30px] leading-none font-semibold tracking-[0.01em] text-ink tabular-nums">
                {fact.value}
              </dd>
            </div>
          ))}
        </dl>

        <section className="mt-12 grid gap-6 lg:grid-cols-[1.08fr_0.92fr]">
          <div className="rounded-[2px] border border-white/10 bg-panel">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-4">
              <div>
                <p className="font-mono text-[9.5px] tracking-[0.22em] text-muted-2 uppercase">Training repository</p>
                <p className="mt-1.5 font-mono text-[14px] text-ink">
                  {TRAINING_REPO.owner}/{TRAINING_REPO.name}
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-[2px] border border-line-2 px-2 py-1 font-mono text-[9.5px] tracking-[0.14em] text-muted uppercase">
                <span
                  className={`h-1.5 w-1.5 rounded-full ${repo.live ? "bg-good" : "bg-warn"}`}
                  aria-hidden="true"
                />
                {repo.live ? "GitHub live" : "Cached facts"}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4">
              <RepoStat icon={Star} label="Stars" value={overview ? formatNumber(overview.stars) : "—"} />
              <RepoStat icon={GitFork} label="Forks" value={overview ? formatNumber(overview.forks) : "—"} />
              <RepoStat icon={Boxes} label="Size" value={sizeMb !== null ? `${sizeMb.toFixed(1)} MB` : "—"} />
              <RepoStat
                icon={Scale}
                label="License"
                value={overview?.license ? overview.license.toUpperCase() : MODEL.license}
              />
            </div>

            <div className="border-t border-line px-5 py-4">
              <p className="font-mono text-[9.5px] tracking-[0.22em] text-muted-2 uppercase">Latest commit</p>
              {latest ? (
                <a
                  href={latest.url}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="group mt-2 block rounded-[2px] border border-line bg-paper-2 px-3.5 py-3 transition hover:border-white/25"
                >
                  <span className="flex items-center gap-2 font-mono text-[10px] text-muted">
                    <GitBranch className="h-3 w-3" aria-hidden="true" />
                    {latest.shortSha}
                    <span className="text-muted-2">/</span>
                    {latest.login ?? latest.author}
                    <span className="ml-auto flex items-center gap-1.5">
                      <Clock className="h-3 w-3" aria-hidden="true" />
                      {formatRelativeTime(new Date(latest.date).getTime())}
                    </span>
                  </span>
                  <span className="mt-1.5 block truncate text-[14px] text-ink-soft transition group-hover:text-ink">
                    {latest.title}
                  </span>
                </a>
              ) : (
                <p className="mt-2 text-[13.5px] text-muted">
                  Commit metadata is temporarily unavailable. The source is still at{" "}
                  <a href={repoUrl(TRAINING_REPO)} className="text-ink underline decoration-white/30 underline-offset-4">
                    github.com/{TRAINING_REPO.owner}/{TRAINING_REPO.name}
                  </a>
                  .
                </p>
              )}
            </div>

            <div className="border-t border-line px-5 py-4">
              <p className="font-mono text-[9.5px] tracking-[0.22em] text-muted-2 uppercase">Repository root</p>
              <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5">
                {(repo.entries.length > 0
                  ? repo.entries
                  : [
                      { name: "qriosera", type: "dir" as const, size: 0 },
                      { name: "scripts", type: "dir" as const, size: 0 },
                      { name: "serve", type: "dir" as const, size: 0 },
                      { name: "tokenizer", type: "dir" as const, size: 0 },
                      { name: "eval", type: "dir" as const, size: 0 },
                      { name: "README.md", type: "file" as const, size: 0 },
                    ]
                ).map((entry) => (
                  <li key={entry.name} className="flex min-w-0 items-center gap-2">
                    {entry.type === "dir" ? (
                      <Folder className="h-3.5 w-3.5 shrink-0 text-muted-2" aria-hidden="true" />
                    ) : (
                      <File className="h-3.5 w-3.5 shrink-0 text-muted-2" aria-hidden="true" />
                    )}
                    <a
                      href={`${repoUrl(TRAINING_REPO)}/tree/${overview?.defaultBranch ?? "main"}/${entry.name}`}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="truncate font-mono text-[12px] text-ink-soft transition hover:text-ink"
                    >
                      {entry.name}
                      {entry.type === "dir" ? "/" : ""}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="flex flex-col gap-6">
            <div className="rounded-[2px] border border-white/10 bg-panel px-5 py-4">
              <div className="flex items-center justify-between gap-3">
                <p className="font-mono text-[9.5px] tracking-[0.22em] text-muted-2 uppercase">Inference server</p>
                <span
                  className={`inline-flex items-center gap-1.5 font-mono text-[9.5px] tracking-[0.14em] uppercase ${
                    upstreamOk ? "text-good" : "text-warn"
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${upstreamOk ? "bg-good animate-soft-pulse" : "bg-warn"}`}
                    aria-hidden="true"
                  />
                  {upstreamOk ? "Operational" : "Degraded"}
                </span>
              </div>
              <p className="mt-3 font-mono text-[12px] break-all text-ink-soft">{MODEL.upstreamUrl}</p>
              <div className="mt-4 grid grid-cols-2 gap-3 border-t border-line pt-4">
                <div>
                  <p className="font-mono text-[9.5px] tracking-[0.18em] text-muted-2 uppercase">Health latency</p>
                  <p className="mt-1 font-mono text-[13px] text-ink tabular-nums">{formatLatency(health.latencyMs)}</p>
                </div>
                <div>
                  <p className="font-mono text-[9.5px] tracking-[0.18em] text-muted-2 uppercase">Reported params</p>
                  <p className="mt-1 font-mono text-[13px] text-ink tabular-nums">
                    {health.parameters !== null ? formatNumber(health.parameters) : formatNumber(MODEL.params)}
                  </p>
                </div>
              </div>
              <p className="mt-4 text-[13px] leading-relaxed text-muted">
                The platform never exposes this host to browsers. Every generation is validated, rate-limited and logged
                by the gateway first.
              </p>
              <Link href="/status" className="mt-4 inline-flex items-center gap-1.5 text-[12px] font-medium text-white transition hover:gap-2">
                Mission Control
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>

            <div className="rounded-[2px] border border-white/10 bg-panel px-5 py-4">
              <p className="font-mono text-[9.5px] tracking-[0.22em] text-muted-2 uppercase">Training run</p>
              <ul className="mt-3 space-y-2.5 text-[13.5px] text-ink-soft">
                <li className="flex items-start gap-2.5">
                  <Database className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted" aria-hidden="true" />
                  {formatNumber(MODEL.trainStories)} TinyStories
                </li>
                <li className="flex items-start gap-2.5">
                  <Cpu className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted" aria-hidden="true" />
                  {MODEL.gpu} · {MODEL.trainTime}
                </li>
                <li className="flex items-start gap-2.5">
                  <Terminal className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted" aria-hidden="true" />
                  {formatNumber(MODEL.trainSteps)} steps · AdamW + cosine
                </li>
                <li className="flex items-start gap-2.5">
                  <Activity className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted" aria-hidden="true" />
                  Validation loss {MODEL.valLoss.toFixed(2)} · dropout {MODEL.dropout}
                </li>
              </ul>
            </div>
          </div>
        </section>

        <section className="mt-14">
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-4">
            <div>
              <p className="eyebrow">Pipeline</p>
              <h2 className="mt-3 font-serif text-[clamp(2rem,4vw,3rem)] leading-[0.92] text-ink uppercase">
                Data to endpoint
              </h2>
            </div>
            <p className="max-w-sm text-[13px] leading-relaxed text-muted">
              Six files carry the model from a raw dataset to the endpoint this platform proxies.
            </p>
          </div>
          <ol className="mt-6 grid gap-px overflow-hidden rounded-[2px] border border-line bg-line sm:grid-cols-2 lg:grid-cols-3">
            {PIPELINE.map((item) => (
              <li key={item.step} className="group bg-paper px-5 py-5 transition hover:bg-paper-2">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="font-display text-[26px] leading-none font-semibold text-white/50 tabular-nums">
                    {item.step}
                  </span>
                  <code className="truncate font-mono text-[10px] text-muted-2">{item.path}</code>
                </div>
                <h3 className="mt-4 text-[15px] font-semibold tracking-[0.04em] text-ink uppercase">{item.title}</h3>
                <p className="mt-2 text-[13.5px] leading-[1.7] text-ink-soft">{item.body}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="mt-14 grid gap-6 lg:grid-cols-[1.08fr_0.92fr]">
          <div className="rounded-[2px] border border-white/10 bg-panel">
            <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
              <p className="font-mono text-[9.5px] tracking-[0.22em] text-muted-2 uppercase">Recent commits</p>
              <a
                href={`${repoUrl(TRAINING_REPO)}/commits/${overview?.defaultBranch ?? "main"}`}
                target="_blank"
                rel="noreferrer noopener"
                className="inline-flex items-center gap-1 font-mono text-[10px] tracking-[0.1em] text-muted uppercase transition hover:text-ink"
              >
                All commits
                <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
              </a>
            </div>
            {repo.commits.length > 0 ? (
              <ul className="divide-y divide-line">
                {repo.commits.map((commit) => (
                  <li key={commit.sha}>
                    <a
                      href={commit.url}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="flex items-start gap-3 px-5 py-3 transition hover:bg-white/[0.02]"
                    >
                      <span className="mt-0.5 font-mono text-[10.5px] text-muted-2">{commit.shortSha}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13.5px] text-ink-soft">{commit.title}</span>
                        <span className="mt-0.5 block font-mono text-[10px] text-muted-2">
                          {commit.login ?? commit.author} · {formatRelativeTime(new Date(commit.date).getTime())}
                        </span>
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-5 py-6 text-[13.5px] text-muted">
                GitHub is not reachable from this deployment right now, so live commit history is hidden rather than
                guessed.
              </p>
            )}
          </div>

          <div className="rounded-[2px] border border-white/10 bg-panel px-5 py-5">
            <p className="font-mono text-[9.5px] tracking-[0.22em] text-muted-2 uppercase">How the pieces connect</p>
            <ol className="mt-4 space-y-0">
              {[
                { title: "Training repository", body: "Code, configs and evaluation live in GitHub.", href: repoUrl(TRAINING_REPO), label: "github.com/MoghalPathan/QrioSera" },
                { title: "Published weights", body: "The 29.4M checkpoint and tokenizer are on Hugging Face.", href: MODEL.weightsUrl, label: "huggingface.co/MoghalPathan/QrioSera-1" },
                { title: "Inference server", body: "FastAPI exposes /generate and /health on the model host.", href: MODEL.upstreamUrl, label: MODEL.upstreamUrl.replace("https://", "") },
                { title: "This platform", body: "Keys, quotas, logs and the playground sit in front of it.", href: "/docs", label: "qriosera.duckdns.org" },
              ].map((node, i, all) => (
                <li key={node.title} className="relative flex gap-3.5 pb-5 last:pb-0">
                  <div className="flex flex-col items-center">
                    <span className="mt-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-[2px] border border-line-2 bg-paper-2 font-mono text-[9.5px] text-muted">
                      {i + 1}
                    </span>
                    {i < all.length - 1 ? <span className="mt-1 w-px flex-1 bg-line-2" aria-hidden="true" /> : null}
                  </div>
                  <div className="min-w-0">
                    <p className="text-[13.5px] font-medium text-ink">{node.title}</p>
                    <p className="mt-0.5 text-[12.5px] leading-relaxed text-muted">{node.body}</p>
                    <a
                      href={node.href}
                      {...(node.href.startsWith("http") ? { target: "_blank", rel: "noreferrer noopener" } : {})}
                      className="mt-1 inline-block truncate font-mono text-[10.5px] text-accent-deep transition hover:text-ink"
                    >
                      {node.label}
                    </a>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <div className="mt-14 flex flex-wrap items-center justify-between gap-4 border-t border-white/10 pt-8">
          <p className="max-w-xl text-[13.5px] leading-relaxed text-muted">
            Apache-2.0 licensed, {formatNumber(MODEL.params)} parameters, {LIMITS.maxNewTokens}-token output cap. Read the{" "}
            <Link href="/docs/models" className="text-white underline decoration-white/30 underline-offset-4 hover:decoration-white">
              full model card
            </Link>
            , learn how to{" "}
            <Link href="/docs/training" className="text-white underline decoration-white/30 underline-offset-4 hover:decoration-white">
              train it yourself
            </Link>{" "}
            or call it from your own app.
          </p>
          <div className="flex flex-wrap gap-2.5">
            <Link href="/playground" className="btn btn-primary h-10 px-4">
              Open playground
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
            <a href={SITE.githubUrl} target="_blank" rel="noreferrer noopener" className="btn btn-outline h-10 px-4">
              GitHub profile
              <ArrowUpRight className="h-3.5 w-3.5 opacity-70" aria-hidden="true" />
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
