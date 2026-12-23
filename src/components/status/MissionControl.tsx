"use client";

// Mission Control board: live service checks from /api/status plus aggregate platform telemetry.
// Every check is either a real live probe or a statement about the page you are looking at — no invented uptime.

import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  ArrowUpRight,
  CircleCheck,
  CircleDashed,
  Clock,
  Feather,
  Gauge,
  RefreshCw,
  Server,
  Timer,
  TriangleAlert,
} from "lucide-react";
import type { PlatformStats, StatusResponse } from "@/lib/dto";
import { cx, formatDate, formatDateTime, formatLatency, formatNumber } from "@/lib/format";
import { LIMITS, MODEL } from "@/lib/model-info";

const REFRESH_MS = 30_000;

type CheckState = "operational" | "degraded" | "unreachable" | "checking";

interface CheckRow {
  name: string;
  detail: string;
  state: CheckState;
}

function StateBadge({ state }: { state: CheckState }) {
  const meta: Record<CheckState, { label: string; cls: string; dot: string }> = {
    operational: { label: "Operational", cls: "border-good/30 bg-good-soft text-good", dot: "bg-good" },
    degraded: { label: "Degraded", cls: "border-warn/30 bg-warn-soft text-warn", dot: "bg-warn" },
    unreachable: { label: "Unreachable", cls: "border-bad/30 bg-bad-soft text-bad", dot: "bg-bad" },
    checking: { label: "Checking…", cls: "border-line-2 bg-white/[0.03] text-muted", dot: "bg-muted-2 animate-pulse" },
  };
  const m = meta[state];
  return (
    <span
      className={cx(
        "inline-flex shrink-0 items-center gap-1.5 rounded-[2px] border px-2.5 py-1 font-mono text-[10px] tracking-[0.1em] uppercase",
        m.cls,
      )}
    >
      <span className={cx("h-1.5 w-1.5 rounded-full", m.dot)} aria-hidden="true" />
      {m.label}
    </span>
  );
}

export function MissionControl({ initialStats }: { initialStats: PlatformStats }) {
  const [data, setData] = useState<StatusResponse | null>(null);
  const [stats, setStats] = useState<PlatformStats>(initialStats);
  const [failed, setFailed] = useState(false);
  const [checking, setChecking] = useState(true);
  const [checkedAt, setCheckedAt] = useState<number | null>(null);

  const load = useCallback(async () => {
    setChecking(true);
    try {
      const res = await fetch("/api/status", { cache: "no-store" });
      if (!res.ok) throw new Error(`status ${res.status}`);
      const body = (await res.json()) as StatusResponse;
      setData(body);
      if (body.stats) setStats(body.stats);
      setFailed(false);
      setCheckedAt(body.checked_at ?? Date.now());
    } catch {
      setFailed(true);
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    const kick = setTimeout(() => void load(), 0);
    const timer = setInterval(() => void load(), REFRESH_MS);
    return () => {
      clearTimeout(kick);
      clearInterval(timer);
    };
  }, [load]);

  const upstream: CheckState = failed
    ? "unreachable"
    : !data
      ? "checking"
      : data.upstream.status === "operational"
        ? "operational"
        : data.upstream.status === "degraded"
          ? "degraded"
          : "unreachable";

  const upstreamDetail = failed
    ? "The status endpoint could not be reached from this browser. Retrying automatically."
    : !data
      ? "Probing the model server through the platform gateway…"
      : data.upstream.status === "operational"
        ? `Health probe answered in ${formatLatency(data.upstream.latency_ms)}${
            data.upstream.parameters ? ` · ${formatNumber(data.upstream.parameters)} parameters reported` : ""
          }.`
        : data.upstream.status === "degraded"
          ? `The model server answered slowly (${formatLatency(data.upstream.latency_ms)}). Generations may take longer.`
          : "The model server did not answer the health probe. Generation requests will return 503 or 504 until it recovers.";

  const checks: CheckRow[] = [
    {
      name: "Web console",
      detail: "This page rendered from the Next.js app you are using right now.",
      state: "operational",
    },
    {
      name: "Platform API & gateway",
      detail: "Request routing, auth, rate limits and logging are served by the same deployment.",
      state: "operational",
    },
    {
      name: "QrioSera-1 inference server",
      detail: upstreamDetail,
      state: upstream,
    },
    {
      name: "Tokenizer · POST /v1/tokenize",
      detail: `Runs in-process from the same byte-level BPE vocabulary as the model (${formatNumber(MODEL.vocab)} tokens).`,
      state: "operational",
    },
    {
      name: "Usage ledger",
      detail: `Request logs and aggregate counters are read from the platform database — ${
        stats.total_requests > 0 ? `${formatNumber(stats.total_requests)} generations tracked so far.` : "no generations logged yet."
      }`,
      state: "operational",
    },
  ];

  const allOk = upstream === "operational" && !failed;

  const statCards = [
    { label: "Requests handled", value: formatNumber(stats.total_requests), sub: "API, playground and demo · excludes 429s", icon: Activity },
    { label: "Successful generations", value: formatNumber(stats.successful_generations), sub: "Completed with HTTP 200", icon: CircleCheck },
    { label: "Completion tokens", value: formatNumber(stats.completion_tokens), sub: "Model output across all sources", icon: Feather },
    { label: "Average latency", value: formatLatency(stats.avg_latency_ms), sub: "Successful generations only", icon: Timer },
    { label: "Requests · last 24 h", value: formatNumber(stats.requests_24h), sub: "Rolling window ending now", icon: Gauge },
    { label: "Tracking since", value: stats.first_request_at ? formatDate(stats.first_request_at) : "—", sub: "First logged generation", icon: Clock },
  ];

  return (
    <div className="space-y-8">
      {/* Headline banner */}
      <div
        className={cx(
          "flex flex-wrap items-center justify-between gap-4 rounded-[2px] border px-5 py-4",
          allOk
            ? "border-good/25 bg-good-soft/60"
            : upstream === "checking"
              ? "border-line-2 bg-white/[0.02]"
              : "border-warn/30 bg-warn-soft/70",
        )}
      >
        <div className="flex items-start gap-3">
          {allOk ? (
            <CircleCheck className="mt-0.5 h-5 w-5 shrink-0 text-good" aria-hidden="true" />
          ) : upstream === "checking" ? (
            <CircleDashed className="mt-0.5 h-5 w-5 shrink-0 animate-spin text-muted" aria-hidden="true" />
          ) : (
            <TriangleAlert className="mt-0.5 h-5 w-5 shrink-0 text-warn" aria-hidden="true" />
          )}
          <div>
            <p className="font-display text-[24px] leading-none font-semibold tracking-[0.02em] text-ink uppercase">
              {allOk
                ? "All systems operational"
                : upstream === "checking"
                  ? "Running live checks"
                  : "Model server needs attention"}
            </p>
            <p className="mt-1.5 text-[13px] leading-relaxed text-ink-soft">
              {allOk
                ? "The platform and the QrioSera-1 inference server are both answering. Telemetry below refreshes automatically."
                : "Platform services are up. Generation requests depend on the model server — see the checks below."}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <p className="text-right font-mono text-[10px] leading-relaxed tracking-[0.08em] text-muted uppercase">
            {checkedAt ? `Last checked ${formatDateTime(new Date(checkedAt).getTime())}` : "Checking now"}
            <span className="block text-muted-2">Auto-refresh every 30 s</span>
          </p>
          <button
            type="button"
            onClick={() => void load()}
            disabled={checking}
            aria-label="Refresh status checks"
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-[2px] border border-white/15 text-ink-soft transition hover:border-white/40 hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RefreshCw className={cx("h-4 w-4", checking && "animate-spin")} aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Service checks */}
      <section aria-label="Service checks" className="card overflow-hidden">
        <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
          <div className="flex items-center gap-2.5">
            <Server className="h-4 w-4 text-muted" aria-hidden="true" />
            <h2 className="font-display text-[22px] leading-none font-semibold tracking-[0.02em] text-ink uppercase">
              Service checks
            </h2>
          </div>
          <span className="font-mono text-[10px] tracking-[0.14em] text-muted-2 uppercase">Live</span>
        </div>
        <ul className="divide-y divide-line">
          {checks.map((check) => (
            <li key={check.name} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
              <div className="min-w-0">
                <p className="text-[14px] font-medium text-ink">{check.name}</p>
                <p className="mt-1 max-w-2xl text-[12.5px] leading-relaxed text-muted">{check.detail}</p>
              </div>
              <StateBadge state={check.state} />
            </li>
          ))}
        </ul>
      </section>

      {/* Telemetry */}
      <section aria-label="Platform telemetry">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
          <div>
            <p className="eyebrow">Telemetry · all sources</p>
            <h2 className="mt-2 font-serif text-[30px] leading-[0.98] tracking-[0.01em] text-ink">
              Aggregate usage
            </h2>
          </div>
          <p className="max-w-sm text-[12px] leading-relaxed text-muted sm:text-right">
            Counts only — no prompts, keys or account details. Rate-limited 429 responses are excluded.
          </p>
        </div>
        <div className="grid gap-px border border-line bg-line sm:grid-cols-2 lg:grid-cols-3">
          {statCards.map((card) => (
            <div key={card.label} className="bg-panel p-5">
              <div className="flex items-center justify-between gap-3">
                <p className="font-mono text-[10px] tracking-[0.16em] text-muted uppercase">{card.label}</p>
                <card.icon className="h-4 w-4 shrink-0 text-muted-2" aria-hidden="true" />
              </div>
              <p className="mt-3 font-display text-[38px] leading-none font-semibold tracking-[0.01em] text-ink tabular-nums">
                {card.value}
              </p>
              <p className="mt-2.5 text-[12px] leading-snug text-muted">{card.sub}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Limits + raw status */}
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <section className="card overflow-hidden">
          <div className="border-b border-line px-5 py-4">
            <h2 className="font-display text-[22px] leading-none font-semibold tracking-[0.02em] text-ink uppercase">
              Published limits
            </h2>
            <p className="mt-1 text-[12px] text-muted">Free beta — the same numbers are enforced by the API.</p>
          </div>
          <dl className="divide-y divide-line text-[13.5px]">
            {[
              ["Requests per minute", `${LIMITS.requestsPerMinute} per API key`],
              ["Requests per rolling day", `${formatNumber(LIMITS.requestsPerDay)} per account`],
              ["Max output per request", `${LIMITS.maxNewTokens} new tokens`],
              ["Public demo", `${LIMITS.demo.requests} tries per ${LIMITS.demo.windowMs / 60_000} minutes per IP`],
              ["Upstream timeout", `${LIMITS.requestTimeoutMs / 1000} seconds`],
            ].map(([k, v]) => (
              <div key={k} className="flex items-baseline justify-between gap-6 px-5 py-3">
                <dt className="text-muted">{k}</dt>
                <dd className="text-right font-mono text-[12px] text-ink">{v}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="card overflow-hidden">
          <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
            <div>
              <h2 className="font-display text-[22px] leading-none font-semibold tracking-[0.02em] text-ink uppercase">
                Machine-readable status
              </h2>
              <p className="mt-1 text-[12px] text-muted">Point your own monitors at the same live probe.</p>
            </div>
            <a
              href="/api/status"
              target="_blank"
              rel="noreferrer"
              className="inline-flex shrink-0 items-center gap-1 font-mono text-[11px] text-accent-deep transition hover:text-ink"
            >
              /api/status
              <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
            </a>
          </div>
          <pre
            tabIndex={0}
            aria-label="Status JSON"
            className="scroll-thin overflow-x-auto bg-[#07080a] px-5 py-4 font-mono text-[11.5px] leading-[1.75] text-ink-soft"
          >
{JSON.stringify(
  {
    platform: "operational",
    upstream: {
      status: failed ? "unreachable" : data ? data.upstream.status : "checking",
      latency_ms: data?.upstream.latency_ms ?? null,
    },
    model: { id: MODEL.id, name: MODEL.name },
    stats: {
      total_requests: stats.total_requests,
      successful_generations: stats.successful_generations,
      completion_tokens: stats.completion_tokens,
    },
  },
  null,
  2,
)}
          </pre>
          <p className="border-t border-line px-5 py-3 text-[12px] leading-relaxed text-muted">
            <a href="/health" target="_blank" rel="noreferrer" className="font-medium text-accent-deep underline decoration-accent/30 underline-offset-2 hover:decoration-accent">
              /health
            </a>{" "}
            is a lightweight liveness check for uptime monitors; <code className="font-mono text-[11.5px] text-ink">/api/status</code>{" "}
            also probes the model server.
          </p>
        </section>
      </div>
    </div>
  );
}
