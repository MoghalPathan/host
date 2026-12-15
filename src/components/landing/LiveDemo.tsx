"use client";

// Public landing demo: prompt presets, per-IP counter and graceful 429 handling.

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, CircleAlert, LoaderCircle, Sparkles, WandSparkles } from "lucide-react";
import type { ApiErrorBody, DemoResponse } from "@/lib/dto";
import { cx, formatLatency } from "@/lib/format";
import { LIMITS } from "@/lib/model-info";

const PRESETS = [
  { label: "Little robot", prompt: "Once upon a time, a little robot named Pip" },
  { label: "Shiny red ball", prompt: "One day, a little girl named Mia found a shiny red ball in the garden." },
  { label: "Little dragon", prompt: "The little dragon was afraid of the dark, so" },
  { label: "Shiny key", prompt: "A boy named Tim found a shiny key under the old tree." },
];

type DemoResult = DemoResponse & { prompt: string };
const MAX_PROMPT = LIMITS.demo.maxPromptChars;

export function LiveDemo({ authenticated }: { authenticated: boolean }) {
  const [prompt, setPrompt] = useState(PRESETS[1].prompt);
  const [result, setResult] = useState<DemoResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [remaining, setRemaining] = useState<number | null>(null);
  const startedAt = useRef(0);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  useEffect(() => {
    if (!loading) return;
    const timer = setInterval(() => {
      setElapsed((Date.now() - startedAt.current) / 1000);
    }, 100);
    return () => clearInterval(timer);
  }, [loading]);

  const chars = Array.from(prompt).length;
  const tooLong = chars > MAX_PROMPT;
  const canGenerate = !loading && prompt.trim().length > 0 && !tooLong;

  async function generate() {
    if (!canGenerate) return;
    const sentPrompt = prompt;
    setLoading(true);
    setElapsed(0);
    setError(null);
    setResult(null);
    startedAt.current = Date.now();

    try {
      const res = await fetch("/api/demo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: sentPrompt,
          max_new_tokens: LIMITS.demo.defaultNewTokens,
          temperature: LIMITS.defaultTemperature,
          top_k: LIMITS.defaultTopK,
        }),
      });
      const data: unknown = await res.json().catch(() => null);
      if (!res.ok) {
        const body = data as ApiErrorBody | null;
        if (res.status === 429) setRemaining(0);
        throw new Error(body?.error?.message || `Generation failed (HTTP ${res.status}). Please try again.`);
      }
      const ok = data as DemoResponse;
      if (alive.current) {
        setResult({ ...ok, prompt: sentPrompt });
        setRemaining(ok.remaining);
      }
    } catch (err) {
      if (alive.current) {
        const message =
          err instanceof TypeError
            ? "Couldn't reach the platform. Check your connection and try again."
            : err instanceof Error
              ? err.message
              : "Something went wrong. Please try again.";
        setError(message);
      }
    } finally {
      if (alive.current) setLoading(false);
    }
  }

  return (
    <div className="overflow-hidden rounded-[2px] border border-white/10 bg-panel">
      {/* Header */}
      <div className="flex items-center justify-between gap-3 border-b border-line bg-white/[0.02] px-5 py-3.5 sm:px-6">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-[2px] bg-ink text-paper">
            <WandSparkles className="h-4 w-4" />
          </span>
          <div>
            <p className="text-[13.5px] leading-tight font-medium text-ink">Try QrioSera-1</p>
            <p className="font-mono text-[10.5px] text-muted">live model · no sign-up</p>
          </div>
        </div>
        <span className="pill font-mono text-[10.5px]">
          <span className="h-1.5 w-1.5 rounded-full bg-good" aria-hidden="true" />
          qriosera-1
        </span>
      </div>

      {/* Prompt */}
      <div className="px-5 pt-5 sm:px-6">
        <div className="mb-2 flex items-center justify-between">
          <label htmlFor="demo-prompt" className="eyebrow">
            Prompt
          </label>
          <span className={cx("font-mono text-[11px] tabular-nums", tooLong ? "text-bad" : "text-muted")}>
            {chars}/{MAX_PROMPT}
          </span>
        </div>
        <textarea
          id="demo-prompt"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
              e.preventDefault();
              generate();
            }
          }}
          disabled={loading}
          rows={2}
          spellCheck={false}
          placeholder="Start a story…"
          className="w-full resize-none rounded-[2px] border border-line-2 bg-panel-2 px-4 py-3 text-[15px] leading-relaxed text-ink transition outline-none placeholder:text-muted-2 focus:border-white/55 focus:ring-1 focus:ring-white/15 disabled:opacity-70"
        />
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              disabled={loading}
              onClick={() => setPrompt(preset.prompt)}
              className={cx(
                "cursor-pointer rounded-[2px] border px-2.5 py-1 font-mono text-[10.5px] tracking-[0.04em] uppercase transition disabled:cursor-not-allowed disabled:opacity-60",
                prompt === preset.prompt
                  ? "border-white bg-white text-black"
                  : "border-line-2 bg-transparent text-muted hover:border-white/40 hover:text-ink",
              )}
            >
              {preset.label}
            </button>
          ))}
        </div>
        <div className="mt-4 flex items-center justify-between gap-3">
          <p className="hidden text-[11.5px] leading-snug text-muted sm:block">
            Up to {LIMITS.demo.maxNewTokens} new tokens
            <br />
            {remaining === null
              ? `${LIMITS.demo.requests} free tries per 5 minutes`
              : `${remaining} of ${LIMITS.demo.requests} free tries left`}
          </p>
          <button
            type="button"
            onClick={generate}
            disabled={!canGenerate}
            className="btn btn-accent h-10 w-full px-5 sm:w-auto"
          >
            {loading ? (
              <>
                <LoaderCircle className="h-4 w-4 animate-spin" />
                Writing… {elapsed.toFixed(1)}s
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                Generate a story
              </>
            )}
          </button>
        </div>
      </div>

      {/* Output */}
      <div className="p-4 sm:p-5">
        <div
          className="min-h-[228px] rounded-[2px] border border-line bg-[#07080a] p-5 sm:p-6"
          aria-live="polite"
          aria-busy={loading}
        >
          {error ? (
            <div className="flex items-start gap-3 rounded-[2px] border border-bad/25 bg-bad-soft px-4 py-3.5 text-[13.5px] leading-relaxed text-bad">
              <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <p>{error}</p>
                <Link
                  href={authenticated ? "/dashboard" : "/signup?next=/playground"}
                  className="mt-1.5 inline-flex items-center gap-1 font-medium underline underline-offset-2 hover:text-ink"
                >
                  {authenticated ? "Open the Playground" : "Create a free account to keep going"}
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          ) : loading ? (
            <div>
              <p className="font-serif text-[19px] leading-[1.72] whitespace-pre-wrap text-ink/45">{prompt}</p>
              <div className="mt-4 space-y-3" aria-hidden="true">
                {["w-[94%]", "w-[88%]", "w-[96%]", "w-[62%]"].map((w, i) => (
                  <div
                    key={i}
                    className={cx(
                      "h-[13px] animate-shimmer rounded-[1px] bg-[linear-gradient(90deg,rgba(255,255,255,0.05)_25%,rgba(255,255,255,0.16)_50%,rgba(255,255,255,0.05)_75%)] bg-[length:200%_100%]",
                      w,
                    )}
                  />
                ))}
              </div>
              <p className="mt-5 font-mono text-[11px] text-muted">
                QrioSera-1 is writing on its CPU server… {elapsed.toFixed(1)}s
              </p>
            </div>
          ) : result ? (
            <div className="animate-fade-in">
              <p className="font-serif text-[19px] leading-[1.72] whitespace-pre-wrap text-ink sm:text-[20px]">
                <span className="text-muted">{result.prompt}</span>
                {result.text.length > 0 ? (
                  <span>{result.text}</span>
                ) : (
                  <span className="text-muted"> (the model stopped right away — try another opening)</span>
                )}
                <span
                  className="ml-0.5 inline-block h-[1.05em] w-[2px] translate-y-[0.16em] animate-blink bg-accent"
                  aria-hidden="true"
                />
              </p>
              <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line pt-3.5 font-mono text-[11px] text-muted">
                <span>{result.completion_tokens} tokens</span>
                <span>{formatLatency(result.latency_ms)}</span>
                <span>finish: {result.finish_reason}</span>
                <Link
                  href={authenticated ? "/playground" : "/signup?next=/playground"}
                  className="ml-auto inline-flex items-center gap-1 font-sans text-[12px] font-medium text-accent-deep underline decoration-accent/30 underline-offset-4 transition hover:decoration-accent"
                >
                  Keep going in the Playground
                  <ArrowRight className="h-3 w-3" />
                </Link>
              </div>
            </div>
          ) : (
            <div className="flex min-h-[188px] flex-col items-center justify-center text-center">
              <div className="flex h-10 w-10 items-center justify-center rounded-[2px] border border-line bg-white/[0.03] text-white/70">
                <Sparkles className="h-[18px] w-[18px]" />
              </div>
              <p className="mt-3.5 font-serif text-[20px] text-ink">Every story starts with a line.</p>
              <p className="mt-1 max-w-sm text-[13px] leading-relaxed text-muted">
                Pick a starter above or write your own first sentence, then press{" "}
                <span className="font-medium text-ink-soft">Generate a story</span>. QrioSera-1 writes what happens
                next.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
