"use client";

// Usage chart with metric toggle, failure caps and hover/focus tooltips.

import { useState } from "react";
import type { UsageDay } from "@/lib/dto";
import { cx, formatCompact, formatNumber } from "@/lib/format";

type Metric = "requests" | "tokens";

const TICKS = [1, 0.75, 0.5, 0.25, 0];

/**
 * Daily activity bar chart with a metric toggle and hover/focus tooltips.
 * Pure presentation: all dates and counts come from the server's UTC-day series.
 */
export function UsageChart({ series }: { series: UsageDay[] }) {
  const [metric, setMetric] = useState<Metric>("requests");

  const values = series.map((d) => (metric === "requests" ? d.requests : d.tokens));
  const peak = Math.max(0, ...values);
  // Round the axis ceiling up to four even integer steps so tick labels never repeat.
  const tickStep = Math.max(1, Math.ceil(Math.max(1, peak) / 4));
  const max = tickStep * 4;
  const total = values.reduce((sum, v) => sum + v, 0);
  const step = Math.max(1, Math.ceil(series.length / 7));

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="group"
          aria-label="Chart metric"
          className="inline-flex rounded-[2px] border border-line-2 bg-panel-2 p-0.5"
        >
          {(
            [
              ["requests", "Requests"],
              ["tokens", "Tokens"],
            ] as Array<[Metric, string]>
          ).map(([value, label]) => {
            const active = metric === value;
            return (
              <button
                key={value}
                type="button"
                onClick={() => setMetric(value)}
                aria-pressed={active}
                className={cx(
                  "cursor-pointer rounded-[2px] px-3.5 py-1.5 font-mono text-[10.5px] tracking-[0.08em] uppercase transition",
                  active ? "bg-ink text-paper" : "text-muted hover:text-ink",
                )}
              >
                {label}
              </button>
            );
          })}
        </div>
        <p className="font-mono text-[11px] text-muted">
          {metric === "requests"
            ? `${formatNumber(total)} requests`
            : `${formatNumber(total)} completion tokens`}{" "}
          · peak {formatCompact(peak)}/day
        </p>
      </div>

      <div className="mt-6 flex gap-3">
        {/* Y axis */}
        <div className="relative h-[220px] w-9 shrink-0 font-mono text-[10px] text-muted-2" aria-hidden="true">
          {TICKS.map((t) => (
            <span
              key={t}
              className="absolute right-0 -translate-y-1/2 tabular-nums"
              style={{ top: `${(1 - t) * 100}%` }}
            >
              {formatCompact(Math.round(max * t))}
            </span>
          ))}
        </div>

        <div className="min-w-0 flex-1">
          <div className="relative h-[220px]">
            {/* Grid lines */}
            {TICKS.map((t) => (
              <div
                key={t}
                className="pointer-events-none absolute inset-x-0 border-t border-line"
                style={{ top: `${(1 - t) * 100}%` }}
                aria-hidden="true"
              />
            ))}

            {/* Bars */}
            <div className="absolute inset-0 flex items-end gap-[3px] sm:gap-1.5">
              {series.map((d, i) => {
                const value = metric === "requests" ? d.requests : d.tokens;
                const pct = value > 0 ? Math.max(2.5, (value / max) * 100) : 0;
                const tooltipAlign =
                  series.length === 1
                    ? "left-1/2 -translate-x-1/2"
                    : i === 0
                      ? "left-0"
                      : i === series.length - 1
                        ? "right-0"
                        : "left-1/2 -translate-x-1/2";

                return (
                  <div
                    key={d.date}
                    tabIndex={0}
                    role="img"
                    aria-label={`${d.label}: ${formatNumber(d.requests)} requests, ${formatNumber(d.tokens)} completion tokens, ${formatNumber(d.errors)} failed`}
                    className="group relative flex h-full flex-1 cursor-default items-end outline-none"
                  >
                    {value > 0 ? (
                      <div
                        className="relative w-full rounded-t-[2px] bg-accent/80 transition group-hover:bg-accent group-focus-visible:bg-accent-strong"
                        style={{ height: `${pct}%` }}
                      >
                        {d.errors > 0 ? (
                          <span
                            className="absolute inset-x-0 top-0 h-[4px] rounded-t-[2px] bg-bad"
                            aria-hidden="true"
                          />
                        ) : null}
                      </div>
                    ) : (
                      <div className="h-[2px] w-full bg-line-2" aria-hidden="true" />
                    )}

                    {/* Tooltip */}
                    <div
                      className={cx(
                        "pointer-events-none absolute bottom-full z-20 mb-2 hidden w-max rounded-[2px] border border-white/15 bg-[#14161c] px-3 py-2 text-left font-mono text-[10.5px] leading-relaxed text-ink-soft shadow-[var(--shadow-float)] group-hover:block group-focus-visible:block",
                        tooltipAlign,
                      )}
                    >
                      <span className="mb-0.5 block font-sans text-[11.5px] font-semibold text-white">{d.label}</span>
                      <span className="block">{formatNumber(d.requests)} requests</span>
                      <span className="block">{formatNumber(d.tokens)} tokens</span>
                      {d.errors > 0 ? (
                        <span className="block text-[#ffb4a8]">{formatNumber(d.errors)} failed</span>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* X axis labels */}
          <div className="mt-2 flex gap-[3px] sm:gap-1.5" aria-hidden="true">
            {series.map((d, i) => (
              <div key={d.date} className="min-w-0 flex-1 text-center font-mono text-[10px] text-muted-2">
                {series.length <= 7 || i % step === 0 || i === series.length - 1 ? (
                  <span className="whitespace-nowrap">{d.label}</span>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1.5 font-mono text-[10.5px] text-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-[1px] bg-accent/80" aria-hidden="true" />
          {metric === "requests" ? "Requests per UTC day" : "Completion tokens per UTC day"}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-1.5 w-2.5 rounded-[1px] bg-bad" aria-hidden="true" />
          Days with failed requests (red cap)
        </span>
        <span className="ml-auto hidden text-muted-2 sm:inline">Hover or focus a bar for details</span>
      </div>

      {total === 0 ? (
        <p className="mt-3 rounded-[2px] border border-dashed border-line-2 bg-white/[0.02] px-4 py-3 text-center text-[12.5px] text-muted">
          No {metric === "requests" ? "requests" : "tokens"} recorded in this window yet — generate something in the
          Playground or call the API.
        </p>
      ) : null}
    </div>
  );
}
