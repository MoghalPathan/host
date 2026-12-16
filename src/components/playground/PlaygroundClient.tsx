"use client";

// Session-authenticated playground: controls, generation, history and key attribution.

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CircleAlert,
  CircleCheck,
  Clock,
  Copy,
  CornerDownLeft,
  Feather,
  Globe,
  Hash,
  History,
  KeyRound,
  LoaderCircle,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Timer,
  TriangleAlert,
  WandSparkles,
  X,
  Zap,
} from "lucide-react";
import type { ApiErrorBody, ApiKeyView, AuthUser, PlaygroundResponse } from "@/lib/dto";
import { cx, formatDateTime, formatLatency, singleLine, tokensPerSecond } from "@/lib/format";
import { LIMITS } from "@/lib/model-info";
import { CopyButton } from "@/components/CopyButton";

const PRESETS = [
  { label: "Little robot", prompt: "Once upon a time, a little robot named Pip" },
  { label: "Shiny red ball", prompt: "One day, a little girl named Mia found a shiny red ball in the garden." },
  { label: "Little dragon", prompt: "The little dragon was afraid of the dark, so" },
  { label: "Shiny key", prompt: "A boy named Tim found a shiny key under the old tree." },
  { label: "Park with Max", prompt: "Lily and her dog Max went to the park on a sunny day." },
];

// These mirror the documented API defaults, so "Reset to defaults" matches `POST /v1/generations`.
const DEFAULTS = {
  max_new_tokens: LIMITS.defaultMaxNewTokens,
  temperature: LIMITS.defaultTemperature,
  top_k: LIMITS.defaultTopK,
};

const MAX_HISTORY = 6;

interface Run {
  id: string;
  prompt: string;
  params: { max_new_tokens: number; temperature: number; top_k: number };
  response: PlaygroundResponse;
  at: number;
}

interface FailState {
  code: string | null;
  message: string;
  retryAfter: number | null;
}

function percent(value: number, min: number, max: number): string {
  return `${Math.min(100, Math.max(0, ((value - min) / (max - min)) * 100))}%`;
}

function charCount(text: string): number {
  return Array.from(text).length;
}

function Slider({
  id,
  label,
  hint,
  value,
  display,
  min,
  max,
  step,
  disabled,
  onChange,
}: {
  id: string;
  label: string;
  hint: string;
  value: number;
  display: string;
  min: number;
  max: number;
  step: number;
  disabled?: boolean;
  onChange: (value: number) => void;
}) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-[13px] font-medium text-ink">
          {label}
        </label>
        <output htmlFor={id} className="font-mono text-[12.5px] font-medium text-accent-deep tabular-nums">
          {display}
        </output>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
        className="qs-range mt-3 disabled:cursor-not-allowed disabled:opacity-50"
        style={{ "--fill": percent(value, min, max) } as React.CSSProperties}
      />
      <div className="mt-1.5 flex items-center justify-between font-mono text-[10.5px] text-muted-2">
        <span>{min}</span>
        <span className="text-center font-sans text-[11.5px] text-muted">{hint}</span>
        <span>{max}</span>
      </div>
    </div>
  );
}

export function PlaygroundClient({ user, keys }: { user: AuthUser; keys: ApiKeyView[] }) {
  const router = useRouter();
  const [prompt, setPrompt] = useState(PRESETS[1].prompt);
  const [maxNewTokens, setMaxNewTokens] = useState<number>(DEFAULTS.max_new_tokens);
  const [temperature, setTemperature] = useState<number>(DEFAULTS.temperature);
  const [topK, setTopK] = useState<number>(DEFAULTS.top_k);
  const [selectedKey, setSelectedKey] = useState<string>(keys[0]?.id ?? "");

  const [runs, setRuns] = useState<Run[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [failure, setFailure] = useState<FailState | null>(null);

  // Publish-to-showcase dialog: only successful runs with a non-empty continuation can be published.
  const [publishOpen, setPublishOpen] = useState(false);
  const [publishTitle, setPublishTitle] = useState("");
  const [publishing, setPublishing] = useState(false);
  const [publishError, setPublishError] = useState<string | null>(null);
  const [publishedRunId, setPublishedRunId] = useState<string | null>(null);

  const startedAt = useRef(0);
  const alive = useRef(true);

  useEffect(() => {
    if (!publishOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape" && !publishing) setPublishOpen(false);
    }
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [publishOpen, publishing]);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  useEffect(() => {
    if (!loading) return;
    const timer = setInterval(() => setElapsed((Date.now() - startedAt.current) / 1000), 100);
    return () => clearInterval(timer);
  }, [loading]);

  // If the selected key disappears (e.g. revoked in another tab and keys refreshed), fall back.
  const activeKeys = keys;
  const effectiveKey = activeKeys.some((k) => k.id === selectedKey) ? selectedKey : (activeKeys[0]?.id ?? "");
  const selectedKeyInfo = activeKeys.find((k) => k.id === effectiveKey) ?? null;

  const chars = charCount(prompt);
  const tooLong = chars > LIMITS.maxPromptChars;
  const blank = prompt.trim().length === 0;
  const canGenerate = !loading && !tooLong && !blank;

  const activeRun = useMemo(() => runs.find((r) => r.id === activeId) ?? null, [runs, activeId]);

  const continueText = activeRun ? `${activeRun.prompt}${activeRun.response.text}` : "";
  const canContinue = Boolean(activeRun && activeRun.response.text.length > 0 && charCount(continueText) <= LIMITS.maxPromptChars);
  const paramsDirty =
    maxNewTokens !== DEFAULTS.max_new_tokens || temperature !== DEFAULTS.temperature || topK !== DEFAULTS.top_k;

  function applyDefaults() {
    setMaxNewTokens(DEFAULTS.max_new_tokens);
    setTemperature(DEFAULTS.temperature);
    setTopK(DEFAULTS.top_k);
  }

  function continueStory() {
    if (!activeRun) return;
    const next = `${activeRun.prompt}${activeRun.response.text}`;
    if (charCount(next) > LIMITS.maxPromptChars) return;
    setPrompt(next);
    setFailure(null);
  }

  function loadRun(run: Run) {
    setActiveId(run.id);
    setFailure(null);
    setMaxNewTokens(run.params.max_new_tokens);
    setTemperature(run.params.temperature);
    setTopK(run.params.top_k);
  }

  function openPublish() {
    setPublishTitle("");
    setPublishError(null);
    setPublishOpen(true);
  }

  async function publishStory(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (publishing || !activeRun || !activeRun.response.text.trim()) return;
    setPublishing(true);
    setPublishError(null);
    try {
      const res = await fetch("/api/showcase", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: publishTitle.trim(),
          prompt: activeRun.prompt,
          continuation: activeRun.response.text,
          params: activeRun.params,
        }),
      });
      const data: unknown = await res.json().catch(() => null);
      if (!res.ok) {
        const body = data as ApiErrorBody | null;
        setPublishError(body?.error?.message || `Could not publish the story (HTTP ${res.status}).`);
        setPublishing(false);
        return;
      }
      setPublishedRunId(activeRun.id);
      setPublishing(false);
      setPublishOpen(false);
    } catch {
      setPublishError("Couldn’t reach the server. Check your connection and try again.");
      setPublishing(false);
    }
  }

  async function generate(e?: React.FormEvent<HTMLFormElement>) {
    e?.preventDefault();
    if (!canGenerate) return;
    const sent = {
      prompt,
      max_new_tokens: Math.round(maxNewTokens),
      temperature: Math.round(temperature * 100) / 100,
      top_k: Math.round(topK),
    };
    setLoading(true);
    setElapsed(0);
    setFailure(null);
    startedAt.current = Date.now();

    try {
      const res = await fetch("/api/playground", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...sent, ...(effectiveKey ? { key_id: effectiveKey } : {}) }),
      });
      const data: unknown = await res.json().catch(() => null);
      if (!res.ok) {
        const body = data as ApiErrorBody | null;
        const retryHeader = res.headers.get("retry-after");
        const retryAfter = retryHeader !== null && Number.isFinite(Number(retryHeader)) ? Number(retryHeader) : null;
        if (alive.current) {
          setFailure({
            code: body?.error?.code ?? null,
            message: body?.error?.message || `Generation failed (HTTP ${res.status}). Please try again.`,
            retryAfter,
          });
        }
        return;
      }
      const ok = data as PlaygroundResponse;
      if (!alive.current) return;
      const run: Run = {
        id: ok.id,
        prompt: sent.prompt,
        params: { max_new_tokens: sent.max_new_tokens, temperature: sent.temperature, top_k: sent.top_k },
        response: ok,
        at: Date.now(),
      };
      setRuns((prev) => [run, ...prev.filter((r) => r.id !== run.id)].slice(0, MAX_HISTORY));
      setActiveId(run.id);
    } catch (err) {
      if (!alive.current) return;
      setFailure({
        code: "network_error",
        message:
          err instanceof TypeError
            ? "Couldn’t reach the platform. Check your connection and try again."
            : "Something went wrong while generating. Please try again.",
        retryAfter: null,
      });
    } finally {
      if (alive.current) setLoading(false);
    }
  }

  return (
    <div className="wrap flex-1 py-8 sm:py-10">
      {/* Page head */}
      <div className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <p className="eyebrow">Playground</p>
          <h1 className="mt-3 font-serif text-[38px] leading-[0.93] tracking-[0.01em] text-ink sm:text-[50px]">
            Write the first line. Watch it finish.
          </h1>
          <p className="mt-3 max-w-2xl text-[14.5px] leading-[1.7] text-ink-soft">
            The real <span className="font-medium text-ink">QrioSera-1</span> behind the API. Tune the sampling
            controls, generate, and every run is logged to your usage.{" "}
            <span className="text-muted">
              Hi {user.name.split(" ")[0]} — best with simple children’s stories.
            </span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="pill font-mono text-[10.5px]">
            <Zap className="h-3 w-3 text-accent" aria-hidden="true" />
            {LIMITS.requestsPerMinute} req/min
          </span>
          <span className="pill font-mono text-[10.5px]">
            <Clock className="h-3 w-3 text-muted" aria-hidden="true" />
            2,000 req / 24h
          </span>
          <Link href="/docs/generations" className="pill text-[11.5px] transition hover:border-ink/20 hover:text-ink">
            API reference
          </Link>
        </div>
      </div>

      <div className="mt-8 grid items-start gap-6 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        {/* ───────────── Controls ───────────── */}
        <form onSubmit={generate} className="card overflow-hidden">
          <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-[2px] border border-line bg-white/[0.03] text-ink">
                <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
              </span>
              <h2 className="text-[14px] font-semibold tracking-[-0.01em] text-ink">Inputs</h2>
            </div>
            <span className="font-mono text-[10.5px] tracking-[0.08em] text-muted uppercase">qriosera-1</span>
          </div>

          <div className="space-y-6 px-5 py-5 sm:px-6 sm:py-6">
            {/* Prompt */}
            <div>
              <div className="mb-2 flex items-center justify-between gap-3">
                <label htmlFor="pg-prompt" className="text-[13px] font-medium text-ink">
                  Prompt
                </label>
                <span
                  className={cx(
                    "font-mono text-[11.5px] tabular-nums",
                    tooLong ? "font-medium text-bad" : chars > LIMITS.maxPromptChars * 0.9 ? "text-warn" : "text-muted",
                  )}
                >
                  {chars}/{LIMITS.maxPromptChars}
                </span>
              </div>
              <textarea
                id="pg-prompt"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                    e.preventDefault();
                    void generate();
                  }
                }}
                disabled={loading}
                rows={4}
                spellCheck={false}
                placeholder="Once upon a time…"
                className={cx(
                  "w-full resize-y rounded-[2px] border bg-panel-2 px-4 py-3 text-[15px] leading-[1.65] text-ink transition outline-none placeholder:text-muted-2 focus:ring-1 disabled:opacity-70",
                  tooLong
                    ? "border-bad/50 focus:border-bad focus:ring-bad/20"
                    : "border-line-2 focus:border-white/55 focus:ring-white/15",
                )}
              />
              {tooLong ? (
                <p className="mt-2 flex items-center gap-1.5 text-[12px] text-bad" role="alert">
                  <CircleAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  {chars - LIMITS.maxPromptChars} characters over the {LIMITS.maxPromptChars}-character limit.
                </p>
              ) : null}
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
            </div>

            {/* Sampling controls */}
            <fieldset disabled={loading} className="space-y-6 border-t border-line pt-6">
              <legend className="sr-only">Sampling parameters</legend>
              <Slider
                id="pg-max-tokens"
                label="max_new_tokens"
                hint="Story length cap"
                value={maxNewTokens}
                display={`${maxNewTokens} tokens`}
                min={1}
                max={LIMITS.maxNewTokens}
                step={1}
                onChange={setMaxNewTokens}
              />
              <Slider
                id="pg-temperature"
                label="temperature"
                hint="Lower = safer, higher = more surprising"
                value={temperature}
                display={temperature.toFixed(2)}
                min={LIMITS.minTemperature}
                max={LIMITS.maxTemperature}
                step={0.05}
                onChange={setTemperature}
              />
              <Slider
                id="pg-top-k"
                label="top_k"
                hint={topK === 1 ? "1 = greedy decoding" : "Sample from the k most likely tokens"}
                value={topK}
                display={String(topK)}
                min={LIMITS.minTopK}
                max={LIMITS.maxTopK}
                step={1}
                onChange={setTopK}
              />
              <div className="flex items-center justify-between gap-3">
                <p className="text-[11.5px] leading-snug text-muted">
                  {paramsDirty ? "Settings differ from the API defaults." : "These match the API defaults."}
                </p>
                <button
                  type="button"
                  onClick={applyDefaults}
                  disabled={!paramsDirty || loading}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-[2px] px-2 py-1 text-[12px] font-medium text-muted transition hover:bg-white/[0.06] hover:text-ink disabled:cursor-default disabled:opacity-40"
                >
                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                  Reset to defaults
                </button>
              </div>
            </fieldset>

            {/* Key attribution */}
            <div className="border-t border-line pt-6">
              <div className="mb-2 flex items-center justify-between gap-3">
                <label htmlFor="pg-key" className="flex items-center gap-1.5 text-[13px] font-medium text-ink">
                  <KeyRound className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                  Attribute to API key
                </label>
                <Link
                  href="/dashboard/keys"
                  className="text-[12px] font-medium text-accent-deep underline decoration-accent/30 underline-offset-4 transition hover:decoration-accent"
                >
                  Manage keys
                </Link>
              </div>
              <select
                id="pg-key"
                value={effectiveKey}
                onChange={(e) => setSelectedKey(e.target.value)}
                disabled={loading || activeKeys.length === 0}
                className="input cursor-pointer appearance-none bg-[url('data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%2212%22 height=%2212%22 viewBox=%220 0 24 24%22 fill=%22none%22 stroke=%22%23716e66%22 stroke-width=%222%22><path d=%22m6 9 6 6 6-6%22/></svg>')] bg-[position:right_14px_center] bg-no-repeat pr-10 disabled:cursor-not-allowed disabled:opacity-70"
              >
                {activeKeys.length === 0 ? (
                  <option value="">Account (no API key yet)</option>
                ) : (
                  activeKeys.map((k) => (
                    <option key={k.id} value={k.id}>
                      {k.name} · {k.prefix}••••{k.last4}
                    </option>
                  ))
                )}
              </select>
              <p className="mt-2 text-[11.5px] leading-relaxed text-muted">
                {selectedKeyInfo ? (
                  <>
                    Runs count toward{" "}
                    <span className="font-medium text-ink-soft">
                      {LIMITS.requestsPerMinute} req/min for this key
                    </span>{" "}
                    and your account’s 24-hour quota. Usage shows up under this key.
                  </>
                ) : (
                  <>
                    No active key yet, so runs are attributed to your account (same limits, no key on the log).{" "}
                    <Link
                      href="/dashboard/keys?new=1"
                      className="font-medium text-accent-deep underline decoration-accent/30 underline-offset-2 hover:decoration-accent"
                    >
                      Create a key
                    </Link>{" "}
                    to see per-key usage.
                  </>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 border-t border-line bg-paper-2/40 px-5 py-4 sm:px-6">
            <button type="submit" disabled={!canGenerate} className="btn btn-accent h-11 flex-1 px-5">
              {loading ? (
                <>
                  <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Generating… {elapsed.toFixed(1)}s
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                  Generate
                </>
              )}
            </button>
            <span className="hidden items-center gap-1.5 font-mono text-[11px] text-muted sm:flex">
              <span className="kbd">Ctrl</span>
              <span className="text-muted-2">+</span>
              <span className="kbd">
                <CornerDownLeft className="h-3 w-3" aria-hidden="true" />
              </span>
            </span>
          </div>
        </form>

        {/* ───────────── Output + history ───────────── */}
        <div className="space-y-6">
          <div className="relative overflow-hidden rounded-[2px] border border-night-line bg-night text-night-text shadow-[var(--shadow-float)]">
            <div
              className="pointer-events-none absolute -top-28 -right-20 h-[300px] w-[300px] rounded-full bg-accent/25 blur-[110px]"
              aria-hidden="true"
            />
            <div className="relative flex items-center justify-between gap-3 border-b border-night-line/80 bg-night-2/60 px-5 py-3.5">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-[2px] border border-white/10 bg-white/5 text-night-blue">
                  <WandSparkles className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-[13.5px] leading-tight font-medium text-white">Output</p>
                  <p className="font-mono text-[10.5px] text-night-muted">the model writes; you keep the rest</p>
                </div>
              </div>
              {activeRun && !loading ? (
                <span
                  className={cx(
                    "inline-flex items-center gap-1.5 rounded-[2px] border px-2.5 py-1 font-mono text-[10px] tracking-[0.06em] uppercase",
                    activeRun.response.finish_reason === "eos"
                      ? "border-good/30 bg-good/15 text-[#7fe0b0]"
                      : "border-white/10 bg-white/5 text-night-muted",
                  )}
                >
                  <span
                    className="h-1.5 w-1.5 rounded-full bg-current"
                    aria-hidden="true"
                  />
                  finish_reason: {activeRun.response.finish_reason}
                </span>
              ) : null}
            </div>

            <div className="relative p-5 sm:p-6" aria-live="polite" aria-busy={loading}>
              {loading ? (
                <div>
                  <p className="font-serif text-[19px] leading-[1.72] whitespace-pre-wrap text-night-muted">{prompt}</p>
                  <div className="mt-4 space-y-3" aria-hidden="true">
                    {["w-[94%]", "w-[88%]", "w-[96%]", "w-[62%]"].map((w, i) => (
                      <div
                        key={i}
                        className={cx(
                          "h-[13px] animate-shimmer rounded-[2px] bg-[linear-gradient(90deg,rgba(255,255,255,0.06)_25%,rgba(255,255,255,0.16)_50%,rgba(255,255,255,0.06)_75%)] bg-[length:200%_100%]",
                          w,
                        )}
                      />
                    ))}
                  </div>
                  <div className="mt-6 flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-night-muted">
                    <span className="inline-flex items-center gap-2">
                      <LoaderCircle className="h-3.5 w-3.5 animate-spin text-night-blue" aria-hidden="true" />
                      QrioSera-1 is writing on its CPU server… {elapsed.toFixed(1)}s
                    </span>
                    <span>
                      cp {maxNewTokens} · t {temperature.toFixed(2)} · k {topK}
                    </span>
                  </div>
                  <p className="mt-3 text-[12px] leading-relaxed text-night-muted/80">
                    No streaming yet — the whole continuation arrives at once. {maxNewTokens} tokens usually takes
                    roughly {Math.max(1, Math.round(maxNewTokens / 10))}–{Math.max(2, Math.round(maxNewTokens / 5))}s on
                    the shared CPU server.
                  </p>
                </div>
              ) : failure ? (
                <div className="animate-fade-in">
                  <div className="flex items-start gap-3 rounded-[2px] border border-bad/40 bg-bad/15 px-4 py-3.5 text-[13.5px] leading-relaxed text-[#ffc2b8]">
                    <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="font-medium text-white">Generation failed</p>
                      <p className="mt-0.5">{failure.message}</p>
                      {failure.code ? (
                        <p className="mt-1.5 font-mono text-[11px] text-[#ffc2b8]/70">code: {failure.code}</p>
                      ) : null}
                      {failure.code === "invalid_key" ? (
                        <button
                          type="button"
                          onClick={() => router.refresh()}
                          className="mt-2.5 cursor-pointer rounded-[2px] border border-white/20 px-2.5 py-1 font-sans text-[12px] font-medium text-white transition hover:bg-white/10"
                        >
                          Refresh my keys
                        </button>
                      ) : null}
                    </div>
                  </div>
                  <p className="mt-5 text-[13px] leading-relaxed text-night-muted">
                    Nothing was lost — your prompt and settings are still here.{" "}
                    {failure.retryAfter ? `Retry in about ${failure.retryAfter}s.` : "Adjust the settings and try again."}
                  </p>
                </div>
              ) : activeRun ? (
                <div className="animate-fade-in">
                  <p className="font-serif text-[19px] leading-[1.72] whitespace-pre-wrap text-night-text sm:text-[20px]">
                    <span className="text-night-muted">{activeRun.prompt}</span>
                    {activeRun.response.text.length > 0 ? (
                      <span>{activeRun.response.text}</span>
                    ) : (
                      <span className="text-night-muted">
                        {" "}
                        — the model chose its end token right away. Try a different opening.
                      </span>
                    )}
                    {activeRun.response.finish_reason === "length" ? (
                      <span
                        className="ml-0.5 inline-block h-[1.05em] w-[2px] translate-y-[0.16em] animate-blink bg-night-blue"
                        aria-hidden="true"
                      />
                    ) : null}
                  </p>

                  {activeRun.response.finish_reason === "length" ? (
                    <p className="mt-4 flex items-start gap-2 text-[12px] leading-relaxed text-night-muted">
                      <Feather className="mt-0.5 h-3.5 w-3.5 shrink-0 text-night-blue" aria-hidden="true" />
                      Stopped at the {activeRun.params.max_new_tokens}-token cap. Raise max_new_tokens or continue the
                      story to keep going.
                    </p>
                  ) : null}

                  <div className="mt-5 grid grid-cols-2 gap-px overflow-hidden rounded-[2px] border border-white/10 bg-white/10 sm:grid-cols-4">
                    {[
                      { icon: Timer, label: "Latency", value: formatLatency(activeRun.response.latency_ms) },
                      {
                        icon: Hash,
                        label: "Completion",
                        value: `${activeRun.response.usage.completion_tokens} tok`,
                      },
                      {
                        icon: Zap,
                        label: "Speed",
                        value: tokensPerSecond(activeRun.response.usage.completion_tokens, activeRun.response.latency_ms),
                      },
                      {
                        icon: KeyRound,
                        label: "Attributed to",
                        value: activeRun.response.key ? activeRun.response.key.name : "Account",
                      },
                    ].map((stat) => (
                      <div key={stat.label} className="bg-night px-3.5 py-3">
                        <p className="flex items-center gap-1.5 font-mono text-[9.5px] tracking-[0.12em] text-night-muted uppercase">
                          <stat.icon className="h-3 w-3" aria-hidden="true" />
                          {stat.label}
                        </p>
                        <p className="mt-1.5 truncate text-[13px] font-medium text-white" title={stat.value}>
                          {stat.value}
                        </p>
                      </div>
                    ))}
                  </div>

                  <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-white/10 pt-4">
                    <CopyButton value={activeRun.response.text} variant="dark" label="Copy continuation" />
                    <CopyButton
                      value={`${activeRun.prompt}${activeRun.response.text}`}
                      variant="dark"
                      label="Copy full story"
                    />
                    {activeRun.response.text.trim().length > 0 ? (
                      publishedRunId === activeRun.id ? (
                        <Link
                          href="/showcase"
                          className="inline-flex items-center gap-1.5 rounded-[2px] border border-good/30 bg-good-soft px-2.5 py-1.5 font-mono text-[10.5px] tracking-[0.04em] text-good uppercase transition hover:border-good/60"
                        >
                          <CircleCheck className="h-3.5 w-3.5" aria-hidden="true" />
                          Published · view
                        </Link>
                      ) : (
                        <button
                          type="button"
                          onClick={openPublish}
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-[2px] border border-white/25 bg-white/[0.06] px-2.5 py-1.5 font-mono text-[10.5px] tracking-[0.04em] text-white uppercase transition hover:border-white/60 hover:bg-white/[0.12]"
                        >
                          <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                          Publish
                        </button>
                      )
                    ) : null}
                    {canContinue ? (
                      <button
                        type="button"
                        onClick={continueStory}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-[2px] border border-white/20 bg-white/[0.04] px-2.5 py-1.5 font-mono text-[10.5px] tracking-[0.04em] text-white uppercase transition hover:border-white/50 hover:bg-white/[0.1]"
                      >
                        <CornerDownLeft className="h-3 w-3" aria-hidden="true" />
                        Use full story as prompt
                      </button>
                    ) : null}
                    <span className="ml-auto font-mono text-[10.5px] text-night-muted">
                      {activeRun.response.usage.total_tokens} total tokens
                    </span>
                  </div>
                </div>
              ) : (
                <div className="flex min-h-[300px] flex-col items-center justify-center text-center">
                  <div className="flex h-11 w-11 items-center justify-center rounded-[2px] border border-white/10 bg-white/5 text-night-blue">
                    <Feather className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <p className="mt-4 font-serif text-[22px] text-white">The page is blank on purpose.</p>
                  <p className="mt-2 max-w-sm text-[13px] leading-relaxed text-night-muted">
                    Pick a starter or write your own opening, tune the sliders if you like, then press{" "}
                    <span className="font-medium text-night-text">Generate</span>. The continuation appears here,
                    with the real latency and token counts.
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Session history */}
          <div className="card overflow-hidden">
            <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3.5">
              <div className="flex items-center gap-2">
                <History className="h-4 w-4 text-muted" aria-hidden="true" />
                <h2 className="text-[13.5px] font-semibold text-ink">This session</h2>
                <span className="font-mono text-[10.5px] text-muted">
                  {runs.length}/{MAX_HISTORY} runs
                </span>
              </div>
              {runs.length > 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    setRuns([]);
                    setActiveId(null);
                    setFailure(null);
                  }}
                  disabled={loading}
                  className="cursor-pointer rounded-[2px] px-2 py-1 text-[12px] font-medium text-muted transition hover:bg-white/[0.06] hover:text-ink disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Clear
                </button>
              ) : null}
            </div>

            {runs.length === 0 ? (
              <p className="px-5 py-5 text-[13px] leading-relaxed text-muted">
                Your last {MAX_HISTORY} generations stay here while this tab is open — click any run to bring it back
                into the output panel and reuse its settings. For a permanent record, see{" "}
                <Link
                  href="/dashboard/usage"
                  className="font-medium text-accent-deep underline decoration-accent/30 underline-offset-2 hover:decoration-accent"
                >
                  usage history
                </Link>
                .
              </p>
            ) : (
              <ul className="divide-y divide-line">
                {runs.map((run) => {
                  const active = run.id === activeId && !failure;
                  return (
                    <li key={run.id}>
                      <button
                        type="button"
                        onClick={() => loadRun(run)}
                        disabled={loading}
                        aria-current={active ? "true" : undefined}
                        className={cx(
                          "flex w-full cursor-pointer items-start gap-3 px-5 py-3 text-left transition disabled:cursor-not-allowed disabled:opacity-60",
                          active ? "bg-accent-soft/60" : "hover:bg-paper-2/50",
                        )}
                      >
                        <span
                          className={cx(
                            "mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full",
                            run.response.finish_reason === "eos" ? "bg-good" : "bg-accent",
                          )}
                          aria-hidden="true"
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[13px] font-medium text-ink">
                            {singleLine(run.prompt)}
                          </span>
                          <span className="mt-1 block truncate text-[12px] text-muted">
                            {run.response.text ? singleLine(run.response.text) : "(empty continuation)"}
                          </span>
                        </span>
                        <span className="shrink-0 text-right font-mono text-[10.5px] leading-relaxed text-muted">
                          <span className="block text-ink-soft">{run.response.usage.completion_tokens} tok</span>
                          <span className="block">{formatLatency(run.response.latency_ms)}</span>
                          <span className="block text-muted-2">{formatDateTime(run.at)}</span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <p className="flex items-start gap-2 px-1 text-[12px] leading-relaxed text-muted">
            <Copy className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-2" aria-hidden="true" />
            Runs here are the same model the API serves — requests are queued one at a time on the upstream server.
            Need it in code? See the{" "}
            <Link
              href="/docs/examples"
              className="font-medium text-accent-deep underline decoration-accent/30 underline-offset-2 hover:decoration-accent"
            >
              examples
            </Link>
            .
          </p>
        </div>
      </div>

      {/* ───────────── Publish to showcase dialog ───────────── */}
      {publishOpen && activeRun && activeRun.response.text.trim().length > 0 ? (
        <div
          className="fixed inset-0 z-[60] flex items-end justify-center p-4 sm:items-center"
          role="dialog"
          aria-modal="true"
          aria-labelledby="publish-title"
        >
          <button
            type="button"
            aria-label="Close publish dialog"
            onClick={() => (publishing ? undefined : setPublishOpen(false))}
            className="absolute inset-0 cursor-default bg-black/75 backdrop-blur-[2px]"
          />
          <form
            onSubmit={publishStory}
            className="relative max-h-[92vh] w-full max-w-lg animate-fade-up overflow-y-auto rounded-[2px] border border-white/12 bg-panel p-6 shadow-[var(--shadow-float)]"
          >
            <div className="flex items-start justify-between gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-[2px] border border-white/10 bg-white/[0.04] text-white">
                <Globe className="h-[18px] w-[18px]" aria-hidden="true" />
              </span>
              <button
                type="button"
                onClick={() => setPublishOpen(false)}
                disabled={publishing}
                aria-label="Close"
                className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-[2px] text-muted transition hover:bg-white/[0.06] hover:text-ink disabled:cursor-not-allowed disabled:opacity-50"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <h2 id="publish-title" className="mt-4 font-serif text-[28px] leading-[1.05] tracking-[0.01em] text-ink">
              Publish to the showcase
            </h2>
            <p className="mt-2 text-[13.5px] leading-relaxed text-muted">
              This prompt and the generated continuation will appear publicly on the{" "}
              <Link href="/showcase" className="font-medium text-accent-deep underline decoration-accent/30 underline-offset-2 hover:decoration-accent">
                Showcase
              </Link>{" "}
              page, credited to <span className="font-medium text-ink">{user.name}</span>, along with the sampling settings
              and token counts. Only publish stories you’re happy to share — you can remove yours at any time.
            </p>

            <label htmlFor="publish-story-title" className="label mt-5">
              Title <span className="font-normal text-muted-2 normal-case">(optional)</span>
            </label>
            <input
              id="publish-story-title"
              type="text"
              maxLength={70}
              value={publishTitle}
              onChange={(e) => setPublishTitle(e.target.value)}
              disabled={publishing}
              placeholder="Leave blank to use the opening line"
              autoComplete="off"
              className="input"
            />

            <div className="mt-4 rounded-[2px] border border-line bg-panel-2 px-4 py-3.5 text-[13px] leading-[1.7]">
              <p className="text-muted">
                {activeRun.prompt}
                <span className="text-ink-soft">{activeRun.response.text}</span>
              </p>
            </div>

            {publishError ? (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2.5 rounded-[2px] border border-bad/25 bg-bad-soft px-3.5 py-3 text-[13px] leading-relaxed text-bad"
              >
                <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{publishError}</span>
              </div>
            ) : null}

            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setPublishOpen(false)}
                disabled={publishing}
                className="btn btn-outline h-10 px-4"
              >
                Cancel
              </button>
              <button type="submit" disabled={publishing} className="btn btn-accent h-10 px-5">
                {publishing ? (
                  <>
                    <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
                    Publishing…
                  </>
                ) : (
                  <>
                    <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                    Publish story
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}
