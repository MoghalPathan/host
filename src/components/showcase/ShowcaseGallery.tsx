"use client";

// Public showcase gallery: stories users chose to publish from the playground, with owner-only
// delete and community reports for moderator review.

import { useState } from "react";
import Link from "next/link";
import { CircleAlert, CircleCheck, Feather, Flag, Globe, LoaderCircle, Trash2, TriangleAlert, X } from "lucide-react";
import type { ApiErrorBody, ShowcaseItem } from "@/lib/dto";
import { cx, formatDate, formatNumber } from "@/lib/format";

function errorMessageOf(data: unknown, fallback: string): string {
  const body = data as ApiErrorBody | null;
  return body?.error?.message || fallback;
}

export function ShowcaseGallery({
  initialItems,
  signedIn,
}: {
  initialItems: ShowcaseItem[];
  signedIn: boolean;
}) {
  const [items, setItems] = useState<ShowcaseItem[]>(initialItems);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reportingId, setReportingId] = useState<string | null>(null);
  const [reportReason, setReportReason] = useState("");
  const [reportBusyId, setReportBusyId] = useState<string | null>(null);
  const [reportError, setReportError] = useState<string | null>(null);
  const [reportNotice, setReportNotice] = useState<string | null>(null);
  const [reportedIds, setReportedIds] = useState<Record<string, boolean>>({});

  async function submitReport(e: React.FormEvent<HTMLFormElement>, item: ShowcaseItem) {
    e.preventDefault();
    if (reportBusyId) return;
    const reason = reportReason.trim();
    if (reason.length === 0) {
      setReportError("Tell us briefly what is wrong with this story.");
      return;
    }
    setReportBusyId(item.id);
    setReportError(null);
    try {
      const res = await fetch(`/api/showcase/${encodeURIComponent(item.id)}/report`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason }),
      });
      const data: unknown = await res.json().catch(() => null);
      if (!res.ok) {
        setReportError(errorMessageOf(data, `Could not send the report (HTTP ${res.status}).`));
        setReportBusyId(null);
        return;
      }
      setReportedIds((prev) => ({ ...prev, [item.id]: true }));
      setReportingId(null);
      setReportReason("");
      setReportNotice("Thanks — a moderator will review that story.");
      setReportBusyId(null);
    } catch {
      setReportError("Couldn’t reach the server. Check your connection and try again.");
      setReportBusyId(null);
    }
  }

  async function remove(item: ShowcaseItem) {
    if (deletingId) return;
    setDeletingId(item.id);
    setError(null);
    try {
      const res = await fetch(`/api/showcase/${encodeURIComponent(item.id)}`, { method: "DELETE" });
      const data: unknown = await res.json().catch(() => null);
      if (!res.ok && res.status !== 404) {
        setError(errorMessageOf(data, `Could not remove the story (HTTP ${res.status}).`));
        setDeletingId(null);
        return;
      }
      setItems((prev) => prev.filter((x) => x.id !== item.id));
    } catch {
      setError("Couldn’t reach the server. Check your connection and try again.");
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div>
      {error ? (
        <div
          role="alert"
          className="mb-6 flex items-start justify-between gap-3 rounded-[2px] border border-bad/25 bg-bad-soft px-4 py-3 text-[13px] leading-relaxed text-bad"
        >
          <span className="flex items-start gap-2.5">
            <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            {error}
          </span>
          <button
            type="button"
            onClick={() => setError(null)}
            aria-label="Dismiss error"
            className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-[2px] transition hover:bg-bad/10"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {reportNotice ? (
        <div
          role="status"
          className="mb-6 flex items-start justify-between gap-3 rounded-[2px] border border-good/25 bg-good-soft px-4 py-3 text-[13px] leading-relaxed text-good"
        >
          <span className="flex items-start gap-2.5">
            <CircleCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            {reportNotice}
          </span>
          <button
            type="button"
            onClick={() => setReportNotice(null)}
            aria-label="Dismiss notice"
            className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-[2px] transition hover:bg-good/10"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {items.length === 0 ? (
        <div className="flex flex-col items-center justify-center border border-dashed border-line-2 bg-white/[0.015] px-6 py-20 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-[2px] border border-line bg-white/[0.03] text-white/70">
            <Feather className="h-5 w-5" aria-hidden="true" />
          </span>
          <p className="mt-5 font-serif text-[28px] leading-[1.02] text-ink">No stories published yet.</p>
          <p className="mt-2 max-w-md text-[13.5px] leading-relaxed text-muted">
            The showcase is opt-in. Generate a story in the playground, and if you like it, press{" "}
            <span className="font-medium text-ink-soft">Publish</span> — it will appear here with your name and the
            settings that produced it. Nothing is shared otherwise.
          </p>
          <Link
            href={signedIn ? "/playground" : "/login?next=/playground"}
            className="btn btn-primary mt-6 h-10 px-5"
          >
            <Globe className="h-3.5 w-3.5" aria-hidden="true" />
            {signedIn ? "Open the playground" : "Sign in to publish"}
          </Link>
        </div>
      ) : (
        <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
          {items.map((item) => {
            const busy = deletingId === item.id;
            return (
              <article
                key={item.id}
                className={cx(
                  "flex flex-col overflow-hidden rounded-[2px] border bg-panel transition hover:border-white/25",
                  item.hidden ? "border-bad/40" : "border-white/10",
                )}
              >
                <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
                  <div className="min-w-0">
                    <h2 className="truncate font-display text-[22px] leading-none font-semibold tracking-[0.02em] text-ink uppercase">
                      {item.title}
                    </h2>
                    <p className="mt-2 font-mono text-[10px] tracking-[0.14em] text-muted uppercase">
                      {item.author_name} · {formatDate(item.created_at)}
                    </p>
                  </div>
                  {item.mine ? (
                    <span className="shrink-0 rounded-[2px] border border-white/15 bg-white/[0.04] px-2 py-1 font-mono text-[9.5px] tracking-[0.12em] text-white/70 uppercase">
                      Yours
                    </span>
                  ) : item.official ? (
                    <span className="shrink-0 rounded-[2px] border border-white/15 bg-white/[0.04] px-2 py-1 font-mono text-[9.5px] tracking-[0.12em] whitespace-nowrap text-white/70 uppercase">
                      Official example
                    </span>
                  ) : null}
                </div>

                {item.hidden ? (
                  <div className="mx-5 mt-5 flex items-start gap-2 rounded-[2px] border border-bad/25 bg-bad-soft px-3 py-2 text-[12px] leading-relaxed text-bad">
                    <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Hidden from the public gallery by moderation. Only you can see this story here.</span>
                  </div>
                ) : null}

                <div className="flex-1 px-5 py-5">
                  <p className="font-serif text-[18px] leading-[1.6] text-white/55">
                    {item.prompt}
                    <span className="text-ink">{item.continuation}</span>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 border-t border-line px-5 py-3.5 font-mono text-[10px] text-muted">
                  <span className="rounded-[2px] border border-line-2 bg-white/[0.02] px-2 py-0.5">
                    max_new_tokens {item.params.max_new_tokens}
                  </span>
                  <span className="rounded-[2px] border border-line-2 bg-white/[0.02] px-2 py-0.5">
                    temp {item.params.temperature.toFixed(2)}
                  </span>
                  <span className="rounded-[2px] border border-line-2 bg-white/[0.02] px-2 py-0.5">
                    top_k {item.params.top_k}
                  </span>
                  <span className="ml-auto whitespace-nowrap text-muted-2">
                    {formatNumber(item.prompt_tokens)} in · {formatNumber(item.completion_tokens)} out
                  </span>
                </div>

                {item.mine ? (
                  <div className="border-t border-line bg-white/[0.015] px-5 py-3">
                    <button
                      type="button"
                      onClick={() => void remove(item)}
                      disabled={busy || deletingId !== null}
                      className={cx(
                        "inline-flex cursor-pointer items-center gap-1.5 rounded-[2px] border border-bad/25 px-2.5 py-1.5 font-mono text-[10px] tracking-[0.1em] text-bad uppercase transition hover:border-bad/50 hover:bg-bad-soft disabled:cursor-not-allowed disabled:opacity-50",
                      )}
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      {busy ? "Removing…" : "Remove from showcase"}
                    </button>
                  </div>
                ) : item.official || item.hidden ? null : (
                  <div className="border-t border-line bg-white/[0.015] px-5 py-3">
                    {reportedIds[item.id] ? (
                      <span className="inline-flex items-center gap-1.5 font-mono text-[10px] tracking-[0.1em] text-muted uppercase">
                        <Flag className="h-3 w-3" aria-hidden="true" />
                        Reported for review
                      </span>
                    ) : reportingId === item.id ? (
                      <form onSubmit={(e) => void submitReport(e, item)} className="space-y-2.5" noValidate>
                        <label htmlFor={`report-reason-${item.id}`} className="sr-only">
                          Reason for reporting this story
                        </label>
                        <textarea
                          id={`report-reason-${item.id}`}
                          value={reportReason}
                          onChange={(e) => setReportReason(e.target.value)}
                          rows={2}
                          maxLength={300}
                          autoFocus
                          disabled={reportBusyId !== null}
                          placeholder="What’s wrong with this story?"
                          className="input min-h-[64px] w-full resize-y py-2 text-[12.5px]"
                        />
                        {reportError ? (
                          <p role="alert" className="text-[12px] leading-relaxed text-bad">
                            {reportError}
                          </p>
                        ) : null}
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[10px] text-muted-2">{reportReason.trim().length}/300</span>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setReportingId(null);
                                setReportReason("");
                                setReportError(null);
                              }}
                              disabled={reportBusyId !== null}
                              className="inline-flex cursor-pointer items-center rounded-[2px] border border-line-2 px-2.5 py-1.5 font-mono text-[10px] tracking-[0.1em] text-muted uppercase transition hover:border-white/25 hover:text-ink disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              Cancel
                            </button>
                            <button
                              type="submit"
                              disabled={reportBusyId !== null}
                              className="inline-flex cursor-pointer items-center gap-1.5 rounded-[2px] border border-bad/25 px-2.5 py-1.5 font-mono text-[10px] tracking-[0.1em] text-bad uppercase transition hover:border-bad/50 hover:bg-bad-soft disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              {reportBusyId === item.id ? (
                                <LoaderCircle className="h-3 w-3 animate-spin" aria-hidden="true" />
                              ) : (
                                <Flag className="h-3 w-3" aria-hidden="true" />
                              )}
                              {reportBusyId === item.id ? "Sending…" : "Send report"}
                            </button>
                          </div>
                        </div>
                      </form>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setReportingId(item.id);
                          setReportReason("");
                          setReportError(null);
                          setReportNotice(null);
                        }}
                        disabled={reportBusyId !== null}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-[2px] border border-line-2 px-2.5 py-1.5 font-mono text-[10px] tracking-[0.1em] text-muted uppercase transition hover:border-white/25 hover:text-ink disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <Flag className="h-3 w-3" aria-hidden="true" />
                        Report
                      </button>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {items.length > 0 ? (
        <p className="mt-8 flex items-start gap-2 text-[12px] leading-relaxed text-muted">
          <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-2" aria-hidden="true" />
          Every story here was generated by QrioSera-1. Official examples are marked and maintained by the project;
          community stories are published on purpose by their authors and can be removed by their owner at any time
          or reported by readers for moderator review. The model is a small story model, so expect simple
          children’s-story prose, not essays.
        </p>
      ) : null}
    </div>
  );
}
