// Dashboard overview: onboarding, stats, recent requests, quickstart and 14-day mini chart.

import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  Activity,
  ArrowRight,
  BookOpen,
  CircleAlert,
  CircleCheck,
  Feather,
  KeyRound,
  Plus,
  Sparkles,
  Terminal,
  Timer,
} from "lucide-react";
import { getCurrentUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { cx, formatCompact, formatDate, formatLatency, formatNumber } from "@/lib/format";
import { listApiKeys } from "@/lib/keys";
import { LIMITS } from "@/lib/model-info";
import { getBaseUrl } from "@/lib/site";
import { getUsageSummary } from "@/lib/usage";
import { CodeBlock } from "@/components/CodeBlock";
import { StatusPill } from "@/components/StatusPill";

export const metadata: Metadata = { title: "Overview" };

function sourceLabel(source: string): string {
  if (source === "api") return "API";
  if (source === "playground") return "Playground";
  return source;
}

function keyLabel(keyId: string | null, keyName: string | null): string {
  if (!keyId && !keyName) return "No key";
  return keyName ?? "Deleted key";
}

export default async function DashboardOverviewPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/dashboard");

  const db = await getDb();
  const [keys, usage, baseUrl] = await Promise.all([
    listApiKeys(db, user.id),
    getUsageSummary(db, user.id, 14),
    getBaseUrl(),
  ]);

  const activeKeys = keys.filter((k) => k.revoked_at === null);
  const firstName = user.name.trim().split(/\s+/)[0] || user.name;
  const recent = usage.recent.slice(0, 6);
  const series = usage.series;
  const maxRequests = Math.max(1, ...series.map((d) => d.requests));
  const peakDay = series.reduce((best, d) => (d.requests > best.requests ? d : best), series[0]);

  const quickstart = `curl ${baseUrl}/v1/generations \\
  -H "Authorization: Bearer $QRIOSERA_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "prompt": "Once upon a time, a little robot named Pip",
    "max_new_tokens": 80
  }'`;

  const stats = [
    {
      label: "Requests · 14 days",
      value: formatNumber(usage.totals.requests),
      icon: Activity,
      sub:
        usage.totals.requests === 0
          ? "No requests in this window yet"
          : usage.totals.errors > 0
            ? `${formatNumber(usage.totals.errors)} failed · ${formatNumber(usage.totals.requests - usage.totals.errors)} succeeded`
            : "All succeeded",
    },
    {
      label: "Output tokens · 14 days",
      value: formatCompact(usage.totals.completion_tokens),
      icon: Feather,
      sub: `${formatNumber(usage.totals.total_tokens)} total incl. prompts`,
    },
    {
      label: "Active API keys",
      value: `${usage.active_keys} / ${LIMITS.maxActiveKeys}`,
      icon: KeyRound,
      sub: usage.active_keys === 0 ? "Create one to call the API" : "Revoked keys don’t count toward the limit",
    },
    {
      label: "Avg latency · 14 days",
      value: formatLatency(usage.totals.avg_latency_ms),
      icon: Timer,
      sub: usage.totals.avg_latency_ms === null ? "Shown after your first success" : "For successful generations",
    },
  ];

  return (
    <div className="space-y-6">
      {/* Head */}
      <header className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <p className="eyebrow">Overview</p>
          <h1 className="mt-3 font-serif text-[38px] leading-[0.95] tracking-[0.01em] text-ink sm:text-[46px]">
            Welcome back, {firstName}.
          </h1>
          <p className="mt-2 max-w-xl text-[14px] leading-[1.7] text-ink-soft">
            {usage.totals.requests > 0
              ? `Your keys and playground runs are summarised below. Member since ${formatDate(user.created_at)}.`
              : `Your account is ready — create a key or open the playground to make your first story. Member since ${formatDate(user.created_at)}.`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <StatusPill />
          <Link href="/playground" className="btn btn-primary h-10">
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            Open playground
          </Link>
        </div>
      </header>

      {/* Onboarding when there are no active keys */}
      {activeKeys.length === 0 ? (
        <section className="relative overflow-hidden rounded-[2px] border border-white/12 bg-white/[0.025] p-6 sm:p-7">
          <div
            className="pointer-events-none absolute -top-24 -right-16 h-[260px] w-[260px] rounded-[2px] bg-accent/15 blur-[80px]"
            aria-hidden="true"
          />
          <div className="relative">
            <p className="font-mono text-[10.5px] tracking-[0.22em] text-white/60 uppercase">First steps</p>
            <h2 className="mt-2 max-w-2xl font-serif text-[28px] leading-[1.02] tracking-[0.01em] text-ink sm:text-[34px]">
              {usage.active_keys === 0 && keys.length === 0
                ? "Create an API key to call QrioSera-1 from your own apps."
                : "You have no active API keys — create a new one to keep calling the API."}
            </h2>
            <p className="mt-2 max-w-2xl text-[14px] leading-[1.7] text-ink-soft">
              The Playground works without a key, but API calls need one. Keys are shown once, stored only as a hash,
              and can be revoked instantly.
            </p>
            <ol className="mt-5 grid gap-3 sm:grid-cols-3">
              {[
                ["01", "Create a key", "Name it for where it will live, like production or local-dev."],
                ["02", "Copy it once", "The full secret is displayed a single time — keep it in an env var."],
                ["03", "Send a request", "Use it as a Bearer token against POST /v1/generations."],
              ].map(([num, title, body]) => (
                <li key={num} className="rounded-[2px] border border-line bg-white/[0.03] px-4 py-3.5">
                  <span className="font-mono text-[10.5px] tracking-[0.1em] text-accent-deep">{num}</span>
                  <p className="mt-1 text-[13.5px] font-semibold text-ink">{title}</p>
                  <p className="mt-0.5 text-[12.5px] leading-relaxed text-muted">{body}</p>
                </li>
              ))}
            </ol>
            <div className="mt-5 flex flex-wrap gap-2.5">
              <Link href="/dashboard/keys?new=1" className="btn btn-accent h-10">
                <Plus className="h-4 w-4" aria-hidden="true" />
                Create API key
              </Link>
              <Link href="/docs" className="btn btn-outline h-10">
                <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                Read the docs
              </Link>
            </div>
          </div>
        </section>
      ) : null}

      {/* Stats */}
      <section aria-label="Account summary" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className="card p-5">
            <div className="flex items-center justify-between gap-3">
              <p className="text-[12px] font-medium tracking-[0.01em] text-muted">{s.label}</p>
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[2px] border border-line bg-white/[0.03] text-ink">
                <s.icon className="h-4 w-4" aria-hidden="true" />
              </span>
            </div>
            <p className="mt-3 text-[30px] leading-none font-semibold tracking-[-0.03em] text-ink tabular-nums">
              {s.value}
            </p>
            <p className="mt-2.5 text-[12px] leading-snug text-muted">{s.sub}</p>
          </div>
        ))}
      </section>

      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1.22fr)_minmax(0,0.78fr)]">
        {/* Recent requests */}
        <section className="card min-w-0 overflow-hidden">
          <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
            <div>
              <h2 className="text-[14px] font-semibold tracking-[-0.01em] text-ink">Recent requests</h2>
              <p className="mt-0.5 text-[12px] text-muted">API and Playground generations, newest first</p>
            </div>
            <Link
              href="/dashboard/usage"
              className="inline-flex shrink-0 items-center gap-1 rounded-[2px] px-2 py-1 text-[12.5px] font-medium whitespace-nowrap text-accent-deep transition hover:gap-1.5 hover:text-accent"
            >
              View usage
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          {recent.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
              <span className="flex h-11 w-11 items-center justify-center rounded-[2px] border border-line bg-white/[0.03] text-accent">
                <Feather className="h-5 w-5" aria-hidden="true" />
              </span>
              <p className="mt-4 font-serif text-[21px] text-ink">No requests yet.</p>
              <p className="mt-1.5 max-w-sm text-[13px] leading-relaxed text-muted">
                Generate a story in the Playground or call the API with a key — every request lands here with its
                tokens, latency and status.
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                <Link href="/playground" className="btn btn-primary btn-sm h-9 px-4">
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  Open playground
                </Link>
                <Link href="/docs/generations" className="btn btn-outline btn-sm h-9 px-4">
                  <Terminal className="h-3.5 w-3.5" aria-hidden="true" />
                  API reference
                </Link>
              </div>
            </div>
          ) : (
            <ul className="divide-y divide-line">
              {recent.map((row) => {
                const ok = row.status < 400;
                const preview = row.prompt_preview?.trim() || "—";
                return (
                  <li key={row.id} className="flex items-start gap-3 px-5 py-3.5">
                    <span
                      className={cx(
                        "mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-[2px]",
                        ok ? "bg-good-soft text-good" : "bg-bad-soft text-bad",
                      )}
                      aria-hidden="true"
                    >
                      {ok ? <CircleCheck className="h-3.5 w-3.5" /> : <CircleAlert className="h-3.5 w-3.5" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13.5px] leading-snug text-ink" title={preview}>
                        {preview}
                      </p>
                      <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[10.5px] text-muted">
                        <span
                          className={cx(
                            "rounded px-1.5 py-0.5 tracking-[0.06em] uppercase",
                            row.source === "api" ? "bg-accent-soft text-accent-deep" : "bg-paper-2 text-ink-soft",
                          )}
                        >
                          {sourceLabel(row.source)}
                        </span>
                        <span>{keyLabel(row.key_id, row.key_name)}</span>
                        <span className="text-muted-2">·</span>
                        <span>{formatDate(row.created_at)}</span>
                      </p>
                    </div>
                    <div className="shrink-0 text-right font-mono text-[11px] leading-relaxed text-ink-soft tabular-nums">
                      {ok ? (
                        <span>{formatNumber(row.completion_tokens)} tok</span>
                      ) : (
                        <span className="text-bad">{row.error_code ?? `HTTP ${row.status}`}</span>
                      )}
                      <span className="block text-[10.5px] text-muted">{formatLatency(row.latency_ms)}</span>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          {recent.length > 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-paper-2/40 px-5 py-3 text-[12px] text-muted">
              <span>
                Showing {recent.length} of the latest {formatNumber(usage.recent.length)} requests
              </span>
              <Link
                href="/dashboard/usage"
                className="font-medium text-accent-deep underline decoration-accent/30 underline-offset-4 transition hover:decoration-accent"
              >
                Full usage &amp; logs
              </Link>
            </div>
          ) : null}
        </section>

        {/* Right column */}
        <div className="min-w-0 space-y-6">
          {/* Quickstart */}
          <section className="relative overflow-hidden rounded-[2px] bg-night p-5 text-night-text shadow-[var(--shadow-card)] sm:p-6">
            <div
              className="pointer-events-none absolute -top-20 -right-16 h-[220px] w-[220px] rounded-[2px] bg-accent/25 blur-[90px]"
              aria-hidden="true"
            />
            <div className="relative">
              <p className="font-mono text-[10.5px] tracking-[0.22em] text-white/50 uppercase">Quickstart</p>
              <h2 className="mt-2 font-serif text-[26px] leading-[1.05] tracking-[0.01em] text-white">
                Your first request
              </h2>
              <p className="mt-2 text-[13px] leading-[1.65] text-night-muted">
                Set{" "}
                <code className="rounded border border-white/10 bg-white/5 px-1 py-0.5 font-mono text-[11.5px] text-night-text">
                  QRIOSERA_API_KEY
                </code>{" "}
                to a key from{" "}
                <Link href="/dashboard/keys" className="font-medium text-night-blue underline decoration-night-blue/40 underline-offset-2 hover:decoration-night-blue">
                  API keys
                </Link>
                , then run:
              </p>
              <div className="mt-4">
                <CodeBlock code={quickstart} lang="bash" filename="Terminal" compact />
              </div>
              <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1.5 text-[12.5px]">
                <Link href="/docs/generations" className="font-medium text-night-blue transition hover:text-white">
                  Parameters &amp; response →
                </Link>
                <Link href="/docs/examples" className="font-medium text-night-blue transition hover:text-white">
                  Python &amp; JS examples →
                </Link>
              </div>
            </div>
          </section>

          {/* 14-day mini chart */}
          <section className="card p-5 sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-[14px] font-semibold tracking-[-0.01em] text-ink">Last 14 days</h2>
                <p className="mt-0.5 text-[12px] text-muted">Requests per day (UTC)</p>
              </div>
              <Link
                href="/dashboard/usage"
                className="inline-flex shrink-0 items-center gap-1 rounded-[2px] px-2 py-1 text-[12.5px] font-medium whitespace-nowrap text-accent-deep transition hover:gap-1.5 hover:text-accent"
              >
                Details
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>

            <div className="mt-5 flex h-24 items-end gap-1.5" aria-hidden="true">
              {series.map((d) => {
                const height = d.requests > 0 ? Math.max(6, Math.round((d.requests / maxRequests) * 100)) : 2;
                return (
                  <div
                    key={d.date}
                    className="group relative flex h-full flex-1 items-end"
                    title={`${d.label}: ${formatNumber(d.requests)} requests · ${formatNumber(d.tokens)} tokens`}
                  >
                    <div
                      className={cx(
                        "w-full rounded-t-[2px] transition",
                        d.requests > 0 ? "bg-accent group-hover:bg-accent-strong" : "bg-line-2",
                        d.errors > 0 && d.errors === d.requests && "bg-bad",
                      )}
                      style={{ height: `${height}%` }}
                    />
                  </div>
                );
              })}
            </div>
            <div className="mt-2 flex items-center justify-between font-mono text-[10.5px] text-muted-2">
              <span>{series[0]?.label}</span>
              <span>{series[Math.floor(series.length / 2)]?.label}</span>
              <span>{series[series.length - 1]?.label}</span>
            </div>

            <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-line pt-4 text-[12.5px]">
              <div>
                <dt className="text-muted">Peak day</dt>
                <dd className="mt-0.5 font-medium text-ink">
                  {peakDay && peakDay.requests > 0 ? `${peakDay.label} · ${formatNumber(peakDay.requests)} req` : "—"}
                </dd>
              </div>
              <div>
                <dt className="text-muted">Prompt tokens</dt>
                <dd className="mt-0.5 font-medium text-ink tabular-nums">{formatNumber(usage.totals.prompt_tokens)}</dd>
              </div>
              <div>
                <dt className="text-muted">Completion tokens</dt>
                <dd className="mt-0.5 font-medium text-ink tabular-nums">{formatNumber(usage.totals.completion_tokens)}</dd>
              </div>
              <div>
                <dt className="text-muted">Failed requests</dt>
                <dd className={cx("mt-0.5 font-medium tabular-nums", usage.totals.errors > 0 ? "text-bad" : "text-ink")}>
                  {formatNumber(usage.totals.errors)}
                </dd>
              </div>
            </dl>
          </section>
        </div>
      </div>
    </div>
  );
}
