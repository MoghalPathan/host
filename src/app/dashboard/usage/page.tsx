// Usage page: range selector, summary cards, chart, per-key breakdown and request log.

import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  Activity,
  ArrowRight,
  Download,
  Feather,
  Info,
  KeyRound,
  Plus,
  Sparkles,
  Timer,
  TriangleAlert,
} from "lucide-react";
import { getCurrentUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { cx, formatCompact, formatLatency, formatNumber } from "@/lib/format";
import { LIMITS } from "@/lib/model-info";
import { getUsageSummary } from "@/lib/usage";
import { UsageChart } from "@/components/dashboard/UsageChart";

export const metadata: Metadata = { title: "Usage" };

const RANGES = [7, 14, 30] as const;

function utcDateTime(ts: number): string {
  return new Date(ts).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "UTC",
  });
}

function sourceLabel(source: string): string {
  if (source === "api") return "API";
  if (source === "playground") return "Playground";
  return source;
}

export default async function UsagePage({
  searchParams,
}: {
  searchParams: Promise<{ days?: string | string[] }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/dashboard/usage");

  const params = await searchParams;
  const rawDays = Array.isArray(params.days) ? params.days[0] : params.days;
  const parsedDays = Number(rawDays);
  const days = (RANGES as readonly number[]).includes(parsedDays) ? parsedDays : 14;

  const db = await getDb();
  const summary = await getUsageSummary(db, user.id, days);
  const { totals, series, keys, recent } = summary;

  const errorRate = totals.requests > 0 ? (totals.errors / totals.requests) * 100 : 0;
  const maxKeyRequests = Math.max(1, ...keys.map((k) => k.requests));

  const stats = [
    {
      label: "Requests",
      value: formatNumber(totals.requests),
      icon: Activity,
      sub:
        totals.requests === 0
          ? `No requests in the last ${days} days`
          : `${formatNumber(totals.requests - totals.errors)} succeeded · ${formatNumber(totals.errors)} failed`,
    },
    {
      label: "Completion tokens",
      value: formatCompact(totals.completion_tokens),
      title: `${formatNumber(totals.completion_tokens)} completion tokens`,
      icon: Feather,
      sub: `${formatNumber(totals.prompt_tokens)} prompt + ${formatNumber(totals.completion_tokens)} completion`,
    },
    {
      label: "Error rate",
      value: totals.requests === 0 ? "—" : `${errorRate === 0 ? "0" : errorRate < 1 ? errorRate.toFixed(1) : errorRate.toFixed(0)}%`,
      icon: TriangleAlert,
      sub:
        totals.errors === 0
          ? "No failed requests"
          : `${formatNumber(totals.errors)} failed request${totals.errors === 1 ? "" : "s"}`,
    },
    {
      label: "Avg latency",
      value: formatLatency(totals.avg_latency_ms),
      icon: Timer,
      sub: totals.avg_latency_ms === null ? "No successful runs yet" : "Successful generations only",
    },
  ];

  return (
    <div className="space-y-6">
      {/* Head */}
      <header className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <p className="eyebrow">Console · Usage</p>
          <h1 className="mt-3 font-serif text-[38px] leading-[0.95] tracking-[0.01em] text-ink sm:text-[46px]">
            Usage
          </h1>
          <p className="mt-2 max-w-2xl text-[14px] leading-[1.7] text-ink-soft">
            Requests, tokens and latency from your API calls and Playground runs. Daily buckets use UTC; prompt
            previews are stored only for your own signed-in requests and visible only to you.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <nav aria-label="Date range" className="inline-flex rounded-[2px] border border-line-2 bg-panel-2 p-0.5">
            {RANGES.map((r) => {
              const active = r === days;
              return (
                <Link
                  key={r}
                  href={r === 14 ? "/dashboard/usage" : `/dashboard/usage?days=${r}`}
                  aria-current={active ? "true" : undefined}
                  className={cx(
                    "rounded-[2px] px-3.5 py-1.5 font-mono text-[10.5px] tracking-[0.08em] uppercase transition",
                    active ? "bg-ink text-paper" : "text-muted hover:text-ink",
                  )}
                >
                  {r} days
                </Link>
              );
            })}
          </nav>
          <a
            href={`/api/usage/export?days=${days}`}
            download
            className="btn btn-outline h-9 px-3.5"
            title={`Download a CSV of up to 5,000 request-log rows from the last ${days} days (429 responses excluded)`}
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Export CSV
          </a>
        </div>
      </header>

      {/* Stat cards */}
      <section aria-label="Usage summary" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className="card p-5">
            <div className="flex items-center justify-between gap-3">
              <p className="text-[12px] font-medium tracking-[0.01em] text-muted">{s.label}</p>
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[2px] border border-line bg-white/[0.03] text-ink">
                <s.icon className="h-4 w-4" aria-hidden="true" />
              </span>
            </div>
            <p
              className="mt-3 text-[30px] leading-none font-semibold tracking-[-0.03em] text-ink tabular-nums"
              title={s.title}
            >
              {s.value}
            </p>
            <p className="mt-2.5 text-[12px] leading-snug text-muted">{s.sub}</p>
          </div>
        ))}
      </section>

      {/* Chart */}
      <section className="card p-5 sm:p-6">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-[14px] font-semibold tracking-[-0.01em] text-ink">Activity</h2>
            <p className="mt-0.5 text-[12px] text-muted">
              Last {days} UTC days · {series[0]?.label} – {series[series.length - 1]?.label}
            </p>
          </div>
        </div>
        <UsageChart series={series} />
      </section>

      <div className="grid items-start gap-6 xl:grid-cols-[0.85fr_1.15fr]">
        {/* Per-key breakdown */}
        <section className="card overflow-hidden">
          <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
            <div>
              <h2 className="text-[14px] font-semibold tracking-[-0.01em] text-ink">By API key</h2>
              <p className="mt-0.5 text-[12px] text-muted">Last {days} days · includes revoked keys</p>
            </div>
            <Link
              href="/dashboard/keys"
              className="inline-flex items-center gap-1 rounded-[2px] px-2 py-1 text-[12.5px] font-medium text-accent-deep transition hover:gap-1.5 hover:text-accent"
            >
              Manage keys
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          {keys.length === 0 ? (
            <div className="flex flex-col items-center px-6 py-10 text-center">
              <span className="flex h-11 w-11 items-center justify-center rounded-[2px] border border-line bg-white/[0.03] text-accent">
                <KeyRound className="h-5 w-5" aria-hidden="true" />
              </span>
              <p className="mt-4 font-serif text-[20px] text-ink">No API keys yet.</p>
              <p className="mt-1.5 max-w-xs text-[13px] leading-relaxed text-muted">
                Create a key to see requests and tokens broken down per key here. Playground runs without a key still
                count toward your totals.
              </p>
              <Link href="/dashboard/keys?new=1" className="btn btn-accent btn-sm mt-5 h-9 px-4">
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Create API key
              </Link>
            </div>
          ) : (
            <>
              <ul className="divide-y divide-line">
                {keys.map((k) => {
                  const width = k.requests > 0 ? Math.max(3, Math.round((k.requests / maxKeyRequests) * 100)) : 0;
                  return (
                    <li key={k.key_id} className="px-5 py-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="truncate text-[13.5px] font-medium text-ink">{k.name}</span>
                            {k.revoked ? (
                              <span className="rounded-[2px] border border-line bg-paper-2 px-2 py-[1px] font-mono text-[9.5px] tracking-[0.08em] text-muted uppercase">
                                Revoked
                              </span>
                            ) : null}
                          </div>
                          <code className="mt-1 block font-mono text-[11px] text-muted">
                            {k.prefix}••••{k.last4}
                          </code>
                        </div>
                        <div className="shrink-0 text-right">
                          <p className="font-mono text-[12.5px] font-medium text-ink tabular-nums">
                            {formatNumber(k.requests)} <span className="font-sans text-[11px] font-normal text-muted">req</span>
                          </p>
                          <p className="mt-0.5 font-mono text-[10.5px] text-muted tabular-nums">
                            {formatNumber(k.tokens)} tokens out
                          </p>
                        </div>
                      </div>
                      <div className="mt-3 h-1.5 overflow-hidden rounded-[2px] bg-paper-2">
                        <div
                          className={cx("h-full rounded-[2px]", k.revoked ? "bg-muted-2" : "bg-accent")}
                          style={{ width: `${width}%` }}
                        />
                      </div>
                      <p className="mt-1.5 flex items-center justify-between font-mono text-[10.5px] text-muted-2">
                        <span>
                          {k.requests > 0
                            ? `${totals.requests > 0 ? Math.round((k.requests / totals.requests) * 100) : 0}% of all requests`
                            : "No requests in this window"}
                        </span>
                        {k.errors > 0 ? <span className="text-bad">{formatNumber(k.errors)} failed</span> : null}
                      </p>
                    </li>
                  );
                })}
              </ul>
              <p className="border-t border-line bg-paper-2/40 px-5 py-3 text-[11.5px] leading-relaxed text-muted">
                Bars are scaled to your busiest key. Requests made without a key (for example Playground before your
                first key existed) count in the totals but aren’t listed under any key.
              </p>
            </>
          )}
        </section>

        {/* Counting rules */}
        <section className="card p-5 sm:p-6">
          <div className="flex items-center gap-2">
            <Info className="h-4 w-4 text-muted" aria-hidden="true" />
            <h2 className="text-[14px] font-semibold tracking-[-0.01em] text-ink">How usage is counted</h2>
          </div>
          <ul className="mt-4 space-y-3 text-[13px] leading-[1.65] text-ink-soft">
            <li className="flex gap-2.5">
              <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-[2px] bg-accent" aria-hidden="true" />
              <span>
                <strong className="font-medium text-ink">API calls to /v1/generations</strong> and{" "}
                <strong className="font-medium text-ink">Playground runs</strong> are logged here — including
                validation errors and upstream failures, so you can debug them.
              </span>
            </li>
            <li className="flex gap-2.5">
              <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-[2px] bg-accent" aria-hidden="true" />
              <span>
                <strong className="font-medium text-ink">429 responses stay out of your usage</strong> — they aren’t listed
                or counted here, and they never count toward your rate-limit windows, so retrying after a rate limit
                won’t extend it.
              </span>
            </li>
            <li className="flex gap-2.5">
              <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-[2px] bg-accent" aria-hidden="true" />
              <span>
                <strong className="font-medium text-ink">Not in this log:</strong> the public landing-page demo (rate
                limited per IP, prompts never stored), <code className="rounded border border-line bg-paper-2 px-1 py-0.5 font-mono text-[11.5px] text-ink">POST /v1/tokenize</code>{" "}
                (local, unlogged), and rejected 401 key attempts.
              </span>
            </li>
            <li className="flex gap-2.5">
              <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-[2px] bg-accent" aria-hidden="true" />
              <span>
                <strong className="font-medium text-ink">Token counts</strong> come from the model server for
                completions and from the same byte-level BPE tokenizer for prompts.{" "}
                <Link
                  href="/docs/tokenize"
                  className="font-medium text-accent-deep underline decoration-accent/30 underline-offset-2 hover:decoration-accent"
                >
                  Try the tokenizer
                </Link>
                .
              </span>
            </li>
            <li className="flex gap-2.5">
              <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-[2px] bg-accent" aria-hidden="true" />
              <span>
                Your live limits: <strong className="font-medium text-ink">{LIMITS.requestsPerMinute} requests/minute per key</strong> and{" "}
                <strong className="font-medium text-ink">{formatNumber(LIMITS.requestsPerDay)} requests per rolling 24 hours per account</strong>.{" "}
                <Link
                  href="/docs/rate-limits"
                  className="font-medium text-accent-deep underline decoration-accent/30 underline-offset-2 hover:decoration-accent"
                >
                  Rate limits →
                </Link>
              </span>
            </li>
          </ul>
          <div className="mt-5 flex flex-wrap gap-2.5 border-t border-line pt-5">
            <Link href="/playground" className="btn btn-primary btn-sm h-9 px-4">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Generate a story
            </Link>
            <Link href="/docs/examples" className="btn btn-outline btn-sm h-9 px-4">
              API examples
            </Link>
          </div>
        </section>
      </div>

      {/* Request log */}
      <section className="card overflow-hidden">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-line px-5 py-4">
          <div>
            <h2 className="text-[14px] font-semibold tracking-[-0.01em] text-ink">Recent requests</h2>
            <p className="mt-0.5 text-[12px] text-muted">
              Latest {formatNumber(recent.length)} API &amp; Playground requests, all time, newest first
            </p>
          </div>
          <span className="font-mono text-[10.5px] text-muted-2">Times in UTC</span>
        </div>

        {recent.length === 0 ? (
          <div className="flex flex-col items-center px-6 py-12 text-center">
            <span className="flex h-11 w-11 items-center justify-center rounded-[2px] border border-line bg-white/[0.03] text-accent">
              <Feather className="h-5 w-5" aria-hidden="true" />
            </span>
            <p className="mt-4 font-serif text-[21px] text-ink">No requests logged yet.</p>
            <p className="mt-1.5 max-w-md text-[13px] leading-relaxed text-muted">
              Every generation you make in the Playground or through the API will appear here with its prompt preview,
              status, token counts and latency.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              <Link href="/playground" className="btn btn-primary btn-sm h-9 px-4">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                Open playground
              </Link>
              <Link href="/docs/generations" className="btn btn-outline btn-sm h-9 px-4">
                API reference
              </Link>
            </div>
          </div>
        ) : (
          <div className="scroll-thin overflow-x-auto" role="region" aria-label="Request log" tabIndex={0}>
            <table className="w-full min-w-[920px] border-collapse text-left text-[13px]">
              <thead>
                <tr className="border-b border-line bg-paper-2/40 font-mono text-[10px] tracking-[0.12em] text-muted uppercase">
                  <th className="px-5 py-3 font-medium">Time (UTC)</th>
                  <th className="px-3 py-3 font-medium">Source</th>
                  <th className="px-3 py-3 font-medium">Status</th>
                  <th className="px-3 py-3 font-medium">Key</th>
                  <th className="px-3 py-3 font-medium">Prompt preview</th>
                  <th className="px-3 py-3 text-right font-medium">Tokens</th>
                  <th className="px-5 py-3 text-right font-medium">Latency</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {recent.map((row) => {
                  const ok = row.status < 400;
                  return (
                    <tr key={row.id} className="align-top transition hover:bg-paper-2/30">
                      <td className="px-5 py-3.5 font-mono text-[11.5px] whitespace-nowrap text-ink-soft">
                        {utcDateTime(row.created_at)}
                      </td>
                      <td className="px-3 py-3.5">
                        <span
                          className={cx(
                            "inline-flex rounded-[2px] px-2.5 py-1 font-mono text-[10px] tracking-[0.06em] uppercase",
                            row.source === "api"
                              ? "bg-accent-soft text-accent-deep"
                              : "border border-line bg-paper-2 text-ink-soft",
                          )}
                        >
                          {sourceLabel(row.source)}
                        </span>
                      </td>
                      <td className="px-3 py-3.5 whitespace-nowrap">
                        <span
                          className={cx(
                            "inline-flex items-center rounded-[2px] px-2.5 py-1 font-mono text-[10.5px]",
                            ok ? "bg-good-soft text-good" : "bg-bad-soft text-bad",
                          )}
                        >
                          {ok ? `${row.status} OK` : `${row.status}${row.error_code ? ` · ${row.error_code}` : ""}`}
                        </span>
                      </td>
                      <td className="px-3 py-3.5">
                        {row.key_id || row.key_name ? (
                          <>
                            <span className="block text-[13px] text-ink-soft">
                              {row.key_name ?? "Deleted key"}
                            </span>
                            {row.key_prefix ? (
                              <code className="mt-0.5 block font-mono text-[10.5px] text-muted">
                                {row.key_prefix}…
                              </code>
                            ) : null}
                          </>
                        ) : (
                          <span className="text-[12.5px] text-muted-2">No key</span>
                        )}
                      </td>
                      <td className="max-w-[280px] px-3 py-3.5">
                        {row.prompt_preview ? (
                          <span className="line-clamp-2 text-[13px] leading-[1.55] text-ink-soft" title={row.prompt_preview}>
                            {row.prompt_preview}
                          </span>
                        ) : (
                          <span className="text-muted-2">—</span>
                        )}
                      </td>
                      <td className="px-3 py-3.5 text-right font-mono text-[11.5px] whitespace-nowrap text-ink-soft tabular-nums">
                        {row.status === 200 || row.completion_tokens > 0 ? (
                          <>
                            {formatNumber(row.completion_tokens)}
                            <span className="block text-[10px] text-muted">
                              {formatNumber(row.prompt_tokens)} in
                            </span>
                          </>
                        ) : (
                          <span className="text-muted-2">—</span>
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-right font-mono text-[11.5px] whitespace-nowrap text-ink-soft tabular-nums">
                        {formatLatency(row.latency_ms)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
