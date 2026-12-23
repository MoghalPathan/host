"use client";

// Live upstream status indicator; polls /api/status and degrades quietly.

import { useEffect, useState } from "react";
import type { StatusResponse } from "@/lib/dto";
import { cx } from "@/lib/format";

/**
 * Live status of the upstream QrioSera-1 inference server, polled from /api/status.
 * Shows "Checking model status…" until the first response arrives, so SSR and the
 * first client render match.
 */
export function StatusPill({
  tone = "light",
  className,
  showLatency = false,
}: {
  tone?: "light" | "dark";
  className?: string;
  showLatency?: boolean;
}) {
  const [status, setStatus] = useState<StatusResponse | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    async function load() {
      try {
        const res = await fetch("/api/status", { cache: "no-store" });
        if (!res.ok) throw new Error(`status ${res.status}`);
        const data = (await res.json()) as StatusResponse;
        if (!alive) return;
        setStatus(data);
        setFailed(false);
      } catch {
        if (alive) setFailed(true);
      }
    }
    load();
    const timer = setInterval(load, 60_000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, []);

  const state: "loading" | "ok" | "degraded" | "down" =
    !status && !failed
      ? "loading"
      : failed
        ? "down"
        : status?.upstream.status === "operational"
          ? "ok"
          : status?.upstream.status === "degraded"
            ? "degraded"
            : "down";

  const label =
    state === "loading"
      ? "Checking model status…"
      : state === "ok"
        ? "All systems operational"
        : state === "degraded"
          ? "Model server is responding slowly"
          : "Model server is unreachable";

  const dot =
    state === "ok"
      ? "bg-good animate-soft-pulse"
      : state === "loading"
        ? "bg-muted-2 animate-pulse"
        : "bg-warn";

  return (
    <span
      className={cx(
        "inline-flex items-center gap-2 font-mono text-[10.5px] tracking-[0.08em] whitespace-nowrap uppercase",
        tone === "dark" ? "text-white/65" : "text-muted",
        className,
      )}
      title={
        status
          ? `Upstream: ${status.upstream.status}${status.upstream.latency_ms !== null ? ` · ${status.upstream.latency_ms} ms` : ""}${failed ? " · status endpoint unreachable" : ""}`
          : undefined
      }
    >
      <span className={cx("h-1.5 w-1.5 shrink-0 rounded-full", dot)} aria-hidden="true" />
      <span>{label}</span>
      {showLatency && state === "ok" && status?.upstream.latency_ms !== null && status?.upstream.latency_ms !== undefined ? (
        <span className={tone === "dark" ? "text-white/60" : "text-muted-2"}>
          · {Math.round(status.upstream.latency_ms)} ms
        </span>
      ) : null}
    </span>
  );
}
