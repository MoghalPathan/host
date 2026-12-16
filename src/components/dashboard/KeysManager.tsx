"use client";

// API key management: create/reveal, rotate, copy, revoke and delete with confirmations.

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Ban,
  CircleAlert,
  CircleCheck,
  KeyRound,
  LoaderCircle,
  Plus,
  RotateCw,
  ShieldCheck,
  Trash2,
  TriangleAlert,
  X,
} from "lucide-react";
import { CopyButton } from "@/components/CopyButton";
import type { ApiErrorBody, ApiKeyView, CreateKeyResponse } from "@/lib/dto";
import { cx, formatNumber } from "@/lib/format";
import { LIMITS } from "@/lib/model-info";

const NAME_MAX = 48;

function utcDate(ts: number): string {
  return new Date(ts).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

function utcDateTime(ts: number): string {
  return new Date(ts).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "UTC",
  });
}

function maskKey(prefix: string, last4: string): string {
  return `${prefix}••••${last4}`;
}

function errorMessageOf(data: unknown, fallback: string): string {
  const body = data as ApiErrorBody | null;
  return body?.error?.message || fallback;
}

function Modal({
  children,
  onClose,
  labelledBy,
  locked = false,
}: {
  children: React.ReactNode;
  onClose?: () => void;
  labelledBy: string;
  locked?: boolean;
}) {
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  useEffect(() => {
    if (locked || !onClose) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose?.();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [locked, onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center">
      <div
        className="absolute inset-0 bg-black/70 backdrop-blur-[2px]"
        onClick={locked ? undefined : onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        className="relative max-h-[92vh] w-full max-w-md animate-fade-up overflow-y-auto rounded-[2px] border border-white/12 bg-panel p-6 shadow-[var(--shadow-float)]"
      >
        {children}
      </div>
    </div>
  );
}

export function KeysManager({ initialKeys, autoOpen }: { initialKeys: ApiKeyView[]; autoOpen: boolean }) {
  const router = useRouter();
  const [keys, setKeys] = useState<ApiKeyView[]>(initialKeys);

  const [createOpen, setCreateOpen] = useState(autoOpen);
  const [name, setName] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const [reveal, setReveal] = useState<CreateKeyResponse | null>(null);
  const [revealMode, setRevealMode] = useState<"created" | "rotated">("created");

  const [confirm, setConfirm] = useState<{ type: "revoke" | "delete" | "rotate"; key: ApiKeyView } | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const [notice, setNotice] = useState<string | null>(null);

  // Keep in sync when the server component refreshes (router.refresh()).
  // Adjusting state during render is React's recommended pattern for "previous props" sync.
  const [syncedKeys, setSyncedKeys] = useState(initialKeys);
  if (syncedKeys !== initialKeys) {
    setSyncedKeys(initialKeys);
    setKeys(initialKeys);
  }

  const active = keys.filter((k) => k.revoked_at === null);
  const revoked = keys.filter((k) => k.revoked_at !== null);
  const atLimit = active.length >= LIMITS.maxActiveKeys;

  const closeCreate = useCallback(() => {
    setCreateOpen(false);
    setCreateError(null);
    if (autoOpen) router.replace("/dashboard/keys", { scroll: false });
  }, [autoOpen, router]);

  function openCreate() {
    setName("");
    setCreateError(null);
    setCreateOpen(true);
  }

  async function handleCreate(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (creating) return;
    const clean = name.trim().replace(/\s+/g, " ");
    if (Array.from(clean).length > NAME_MAX) {
      setCreateError(`Key name must be ${NAME_MAX} characters or fewer.`);
      return;
    }
    setCreating(true);
    setCreateError(null);
    try {
      const res = await fetch("/api/keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(clean.length > 0 ? { name: clean } : {}),
      });
      const data: unknown = await res.json().catch(() => null);
      if (!res.ok) {
        setCreateError(errorMessageOf(data, `Could not create the key (HTTP ${res.status}).`));
        setCreating(false);
        return;
      }
      const created = data as CreateKeyResponse;
      setKeys((prev) => [created.key, ...prev.filter((k) => k.id !== created.key.id)]);
      setCreating(false);
      closeCreate();
      setRevealMode("created");
      setReveal(created);
      setNotice(null);
      router.refresh();
    } catch {
      setCreateError("Couldn’t reach the server. Check your connection and try again.");
      setCreating(false);
    }
  }

  async function runConfirm() {
    if (!confirm || actionBusy) return;
    const { type, key } = confirm;
    setActionBusy(true);
    setActionError(null);
    try {
      const res =
        type === "revoke"
          ? await fetch(`/api/keys/${encodeURIComponent(key.id)}/revoke`, { method: "POST" })
          : type === "rotate"
            ? await fetch(`/api/keys/${encodeURIComponent(key.id)}/rotate`, { method: "POST" })
            : await fetch(`/api/keys/${encodeURIComponent(key.id)}`, { method: "DELETE" });
      const data: unknown = await res.json().catch(() => null);
      if (!res.ok) {
        setActionError(errorMessageOf(data, `Request failed (HTTP ${res.status}). Please try again.`));
        setActionBusy(false);
        return;
      }
      if (type === "revoke") {
        const updated = (data as { key?: ApiKeyView } | null)?.key;
        const revokedAt = updated?.revoked_at ?? Date.now();
        setKeys((prev) => prev.map((k) => (k.id === key.id ? { ...k, ...updated, revoked_at: revokedAt } : k)));
        setNotice(`Revoked “${key.name}”. Requests using ${maskKey(key.prefix, key.last4)} now return 401 invalid_api_key.`);
      } else if (type === "rotate") {
        const rotated = data as CreateKeyResponse;
        setKeys((prev) => prev.map((k) => (k.id === key.id ? rotated.key : k)));
        setRevealMode("rotated");
        setReveal(rotated);
        setNotice(`Rotated “${key.name}”. The old secret now returns 401 invalid_api_key — copy the new one.`);
      } else {
        setKeys((prev) => prev.filter((k) => k.id !== key.id));
        setNotice(`Deleted “${key.name}”. Its past requests stay in your usage totals.`);
      }
      setActionBusy(false);
      setConfirm(null);
      router.refresh();
    } catch {
      setActionError("Couldn’t reach the server. Check your connection and try again.");
      setActionBusy(false);
    }
  }

  function lastUsedLabel(k: ApiKeyView): string {
    const ts = k.last_request_at ?? k.last_used_at;
    if (!ts) return "never";
    return `${utcDateTime(ts)} UTC`;
  }

  const activeForDisplay = active;

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-muted">
          <span className="pill font-mono text-[11px]">
            <span className="h-1.5 w-1.5 rounded-full bg-good" aria-hidden="true" />
            {active.length} active
          </span>
          <span className="pill font-mono text-[11px]">
            <span className="h-1.5 w-1.5 rounded-full bg-muted-2" aria-hidden="true" />
            {revoked.length} revoked
          </span>
          <span className="hidden text-muted-2 sm:inline">· {LIMITS.maxActiveKeys} active keys max</span>
        </div>
        <button
          type="button"
          onClick={openCreate}
          disabled={atLimit}
          title={atLimit ? `You already have ${LIMITS.maxActiveKeys} active keys — revoke one first` : undefined}
          className="btn btn-accent h-10 px-4"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Create API key
        </button>
      </div>

      {atLimit ? (
        <p className="flex items-start gap-2 rounded-[2px] border border-warn/25 bg-warn-soft px-4 py-3 text-[13px] leading-relaxed text-warn">
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          You’ve reached the limit of {LIMITS.maxActiveKeys} active keys. Revoke a key you no longer use before creating
          another.
        </p>
      ) : null}

      {notice ? (
        <div
          role="status"
          className="flex items-start justify-between gap-3 rounded-[2px] border border-good/25 bg-good-soft px-4 py-3 text-[13.5px] leading-relaxed text-good"
        >
          <span className="flex items-start gap-2.5">
            <CircleCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            {notice}
          </span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Dismiss notification"
            className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-[2px] transition hover:bg-good/10"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {/* Active keys */}
      <section className="card overflow-hidden">
        <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
          <div>
            <h2 className="font-display text-[22px] leading-none font-semibold tracking-[0.02em] text-ink uppercase">
              Active keys
            </h2>
            <p className="mt-1 text-[12px] text-muted">
              Use a key as <code className="font-mono text-[11px] text-ink-soft">Authorization: Bearer &lt;key&gt;</code>{" "}
              on API calls.
            </p>
          </div>
          <span className="shrink-0 font-mono text-[11px] text-muted">{active.length} / {LIMITS.maxActiveKeys}</span>
        </div>

        {activeForDisplay.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
            <span className="flex h-11 w-11 items-center justify-center rounded-[2px] border border-line bg-white/[0.03] text-accent">
              <KeyRound className="h-5 w-5" aria-hidden="true" />
            </span>
            <p className="mt-4 font-serif text-[23px] text-ink">No active API keys.</p>
            <p className="mt-1.5 max-w-sm text-[13px] leading-relaxed text-muted">
              Create a key to call <code className="font-mono text-[12px]">POST /v1/generations</code> and{" "}
              <code className="font-mono text-[12px]">POST /v1/tokenize</code> from your own apps. The full key is shown
              once, right after you create it.
            </p>
            <button type="button" onClick={openCreate} className="btn btn-accent btn-sm mt-5 h-9 px-4">
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Create API key
            </button>
          </div>
        ) : (
          <ul className="divide-y divide-line">
            {activeForDisplay.map((k) => (
              <li key={k.id} className="flex flex-col gap-4 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="truncate text-[14px] font-medium text-ink">{k.name}</h3>
                    <span className="rounded-[2px] bg-good-soft px-2 py-[2px] font-mono text-[9.5px] tracking-[0.12em] text-good uppercase">
                      Active
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5">
                    <code className="rounded-[2px] border border-line-2 bg-panel-2 px-2 py-1 font-mono text-[12px] text-ink">
                      {maskKey(k.prefix, k.last4)}
                    </code>
                    <span className="font-mono text-[10.5px] text-muted">
                      {k.rate_limit_rpm} req/min · {formatNumber(LIMITS.requestsPerDay)} req/24h account-wide
                    </span>
                  </div>
                  <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-muted">
                    <span>Created {utcDate(k.created_at)}</span>
                    <span>Last used {lastUsedLabel(k)}</span>
                    <span>{formatNumber(k.total_requests)} requests</span>
                    <span>{formatNumber(k.total_tokens)} tokens out</span>
                  </p>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  <Link
                    href="/dashboard/usage"
                    className="btn btn-outline btn-sm h-8 px-3 text-[12px]"
                    title="See this key's usage on the Usage page"
                  >
                    Usage
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      setActionError(null);
                      setConfirm({ type: "rotate", key: k });
                    }}
                    title="Issue a new secret for this key; the old secret stops working immediately"
                    className="btn btn-outline btn-sm h-8 px-3 text-[12px] text-ink transition hover:border-white/50 hover:bg-white/[0.08]"
                  >
                    <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
                    Rotate
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActionError(null);
                      setConfirm({ type: "revoke", key: k });
                    }}
                    className="btn btn-sm h-8 border border-bad/25 bg-transparent px-3 text-[12px] text-bad transition hover:border-bad/50 hover:bg-bad-soft"
                  >
                    <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                    Revoke
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Revoked keys */}
      {revoked.length > 0 ? (
        <section className="card overflow-hidden bg-white/[0.015]">
          <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
            <div>
              <h2 className="font-display text-[22px] leading-none font-semibold tracking-[0.02em] text-ink uppercase">
                Revoked keys
              </h2>
              <p className="mt-1 text-[12px] text-muted">
                Kept for reference. Requests with these keys are rejected with 401 invalid_api_key.
              </p>
            </div>
            <span className="shrink-0 font-mono text-[11px] text-muted">{revoked.length}</span>
          </div>
          <ul className="divide-y divide-line">
            {revoked.map((k) => (
              <li key={k.id} className="flex flex-col gap-4 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="truncate text-[14px] font-medium text-ink-soft">{k.name}</h3>
                    <span className="rounded-[2px] border border-line bg-panel-2 px-2 py-[2px] font-mono text-[9.5px] tracking-[0.12em] text-muted uppercase">
                      Revoked
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5">
                    <code className="rounded-[2px] border border-line bg-panel-2 px-2 py-1 font-mono text-[12px] text-muted line-through decoration-muted-2/70">
                      {maskKey(k.prefix, k.last4)}
                    </code>
                  </div>
                  <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-muted">
                    <span>Created {utcDate(k.created_at)}</span>
                    <span>Revoked {k.revoked_at ? utcDate(k.revoked_at) : "—"}</span>
                    <span>{formatNumber(k.total_requests)} past requests</span>
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setActionError(null);
                      setConfirm({ type: "delete", key: k });
                    }}
                    className="btn btn-sm h-8 border border-bad/25 bg-transparent px-3 text-[12px] text-bad transition hover:border-bad/50 hover:bg-bad-soft"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Delete
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {/* Storage note */}
      <div className="flex items-start gap-3 rounded-[2px] border border-line bg-white/[0.02] px-5 py-4 text-[12.5px] leading-relaxed text-muted">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-good" aria-hidden="true" />
        <p>
          Keys are 192-bit secrets generated on the server. We store only a SHA-256 hash plus the short prefix and last
          4 characters shown above — a lost key can’t be recovered, only rotated or revoked. See{" "}
          <Link
            href="/docs/authentication"
            className="font-medium text-accent-deep underline decoration-accent/30 underline-offset-2 hover:decoration-accent"
          >
            Authentication
          </Link>{" "}
          for how to send and rotate keys.
        </p>
      </div>

      {/* ───────────── Create modal ───────────── */}
      {createOpen && !reveal ? (
        <Modal onClose={creating ? undefined : closeCreate} labelledBy="create-key-title">
          <div className="flex items-start justify-between gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-[2px] border border-white/10 bg-white/[0.04] text-white">
              <KeyRound className="h-[18px] w-[18px]" aria-hidden="true" />
            </span>
            <button
              type="button"
              onClick={closeCreate}
              disabled={creating}
              aria-label="Close"
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-[2px] text-muted transition hover:bg-white/[0.06] hover:text-ink disabled:cursor-not-allowed disabled:opacity-50"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
          <h2 id="create-key-title" className="mt-4 font-serif text-[28px] leading-[1.05] tracking-[0.01em] text-ink">
            Create an API key
          </h2>
          <p className="mt-2 text-[13.5px] leading-relaxed text-muted">
            Name it for where it will live so you know what you’re revoking later. The secret is shown once, on the next
            screen.
          </p>

          <form onSubmit={handleCreate} className="mt-5" noValidate>
            <label htmlFor="key-name" className="label">
              Key name <span className="font-normal text-muted-2">(optional)</span>
            </label>
            <input
              id="key-name"
              name="name"
              type="text"
              autoFocus
              autoComplete="off"
              spellCheck={false}
              maxLength={NAME_MAX}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. production, local-dev, notebook"
              disabled={creating}
              className="input"
            />
            <div className="mt-1.5 flex items-center justify-between gap-3 text-[11.5px] text-muted">
              <span>Leave blank to name it “Default key”.</span>
              <span className={cx("font-mono tabular-nums", Array.from(name).length > NAME_MAX && "text-bad")}>
                {Array.from(name).length}/{NAME_MAX}
              </span>
            </div>

            {createError ? (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2.5 rounded-[2px] border border-bad/25 bg-bad-soft px-3.5 py-3 text-[13px] leading-relaxed text-bad"
              >
                <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{createError}</span>
              </div>
            ) : null}

            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button type="button" onClick={closeCreate} disabled={creating} className="btn btn-outline h-10 px-4">
                Cancel
              </button>
              <button type="submit" disabled={creating} className="btn btn-accent h-10 px-5">
                {creating ? (
                  <>
                    <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
                    Creating…
                  </>
                ) : (
                  <>
                    <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                    Create key
                  </>
                )}
              </button>
            </div>
          </form>
        </Modal>
      ) : null}

      {/* ───────────── Reveal modal (shown once) ───────────── */}
      {reveal ? (
        <Modal labelledBy="reveal-key-title" locked>
          <div className="flex items-start justify-between gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-[2px] bg-good-soft text-good">
              {revealMode === "rotated" ? (
                <RotateCw className="h-[18px] w-[18px]" aria-hidden="true" />
              ) : (
                <CircleCheck className="h-5 w-5" aria-hidden="true" />
              )}
            </span>
            <span className="rounded-[2px] bg-good-soft px-2.5 py-1 font-mono text-[10px] tracking-[0.12em] text-good uppercase">
              {revealMode === "rotated" ? "Rotated · shown once" : "Created · shown once"}
            </span>
          </div>
          <h2 id="reveal-key-title" className="mt-4 font-serif text-[28px] leading-[1.05] tracking-[0.01em] text-ink">
            {revealMode === "rotated" ? "Copy your new secret" : "Copy your key now"}
          </h2>
          <p className="mt-2 text-[13.5px] leading-relaxed text-muted">
            <span className="font-medium text-ink">{reveal.key.name}</span> is active. This is the only time the full
            secret is shown — once you close this dialog we can’t show it again.
            {revealMode === "rotated" ? " The previous secret stops working immediately." : ""}
          </p>

          <div className="mt-4 flex items-start gap-2.5 rounded-[2px] border border-warn/25 bg-warn-soft px-3.5 py-3 text-[12.5px] leading-relaxed text-warn">
            <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Store it in a password manager or secret env var. Don’t commit it, and don’t put it in browser code.</span>
          </div>

          <div className="mt-4 overflow-hidden rounded-[2px] border border-night-line bg-night">
            <div className="flex items-center justify-between gap-3 border-b border-night-line/80 px-4 py-2.5">
              <span className="font-mono text-[10.5px] tracking-[0.14em] text-night-muted uppercase">Secret key</span>
              <CopyButton value={reveal.secret} variant="dark" label="Copy key" copiedLabel="Copied!" />
            </div>
            <code className="block px-4 py-4 font-mono text-[13px] leading-[1.7] break-all text-[#e9ecf2] select-all">
              {reveal.secret}
            </code>
          </div>

          <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2.5 rounded-[2px] border border-line bg-white/[0.02] px-4 py-3 text-[12px]">
            <div>
              <dt className="text-muted">Name</dt>
              <dd className="mt-0.5 truncate font-medium text-ink">{reveal.key.name}</dd>
            </div>
            <div>
              <dt className="text-muted">Displayed as</dt>
              <dd className="mt-0.5 font-mono text-[11.5px] text-ink">{maskKey(reveal.key.prefix, reveal.key.last4)}</dd>
            </div>
            <div>
              <dt className="text-muted">Rate limit</dt>
              <dd className="mt-0.5 font-mono text-[11.5px] text-ink">{reveal.key.rate_limit_rpm} req/min</dd>
            </div>
            <div>
              <dt className="text-muted">Created</dt>
              <dd className="mt-0.5 font-mono text-[11.5px] text-ink">{utcDate(reveal.key.created_at)}</dd>
            </div>
          </dl>

          <p className="mt-4 text-[12.5px] leading-relaxed text-muted">
            Send it as{" "}
            <code className="rounded-[2px] border border-line bg-panel-2 px-1.5 py-0.5 font-mono text-[11px] text-ink">
              Authorization: Bearer {reveal.key.prefix}…
            </code>{" "}
            to <code className="font-mono text-[11.5px] text-ink-soft">POST /v1/generations</code> or{" "}
            <code className="font-mono text-[11.5px] text-ink-soft">POST /v1/tokenize</code>.{" "}
            <Link
              href="/docs/examples"
              className="font-medium text-accent-deep underline decoration-accent/30 underline-offset-2 hover:decoration-accent"
            >
              See examples →
            </Link>
          </p>

          <button
            type="button"
            onClick={() => setReveal(null)}
            className="btn btn-primary mt-6 h-11 w-full"
          >
            Done — I’ve saved my key
          </button>
        </Modal>
      ) : null}

      {/* ───────────── Confirm modal ───────────── */}
      {confirm ? (
        <Modal
          onClose={actionBusy ? undefined : () => setConfirm(null)}
          labelledBy="confirm-key-title"
        >
          <span
            className={cx(
              "flex h-10 w-10 items-center justify-center rounded-[2px]",
              confirm.type === "revoke"
                ? "bg-warn-soft text-warn"
                : confirm.type === "rotate"
                  ? "border border-white/10 bg-white/[0.04] text-white"
                  : "bg-bad-soft text-bad",
            )}
          >
            {confirm.type === "revoke" ? (
              <Ban className="h-[18px] w-[18px]" aria-hidden="true" />
            ) : confirm.type === "rotate" ? (
              <RotateCw className="h-[18px] w-[18px]" aria-hidden="true" />
            ) : (
              <Trash2 className="h-[18px] w-[18px]" aria-hidden="true" />
            )}
          </span>
          <h2 id="confirm-key-title" className="mt-4 font-serif text-[28px] leading-[1.05] tracking-[0.01em] text-ink">
            {confirm.type === "revoke"
              ? `Revoke “${confirm.key.name}”?`
              : confirm.type === "rotate"
                ? `Rotate “${confirm.key.name}”?`
                : `Delete “${confirm.key.name}” permanently?`}
          </h2>
          <p className="mt-2 text-[13.5px] leading-relaxed text-muted">
            {confirm.type === "revoke" ? (
              <>
                Any app still using{" "}
                <code className="rounded-[2px] border border-line bg-panel-2 px-1.5 py-0.5 font-mono text-[11.5px] text-ink">
                  {maskKey(confirm.key.prefix, confirm.key.last4)}
                </code>{" "}
                will immediately start receiving <span className="font-medium text-ink">401 invalid_api_key</span>. This
                can’t be undone, and the full key can’t be shown again. Past requests stay in your usage history under
                its name.
              </>
            ) : confirm.type === "rotate" ? (
              <>
                We’ll generate a brand-new secret for this key and show it once. The key’s id, name and history stay the
                same, but any app still using{" "}
                <code className="rounded-[2px] border border-line bg-panel-2 px-1.5 py-0.5 font-mono text-[11.5px] text-ink">
                  {maskKey(confirm.key.prefix, confirm.key.last4)}
                </code>{" "}
                will immediately start receiving <span className="font-medium text-ink">401 invalid_api_key</span>.
              </>
            ) : (
              <>
                This removes the key from your account for good. Its past requests remain in your usage totals and
                recent log, but they will no longer show which key made them.
              </>
            )}
          </p>

          {actionError ? (
            <div
              role="alert"
              className="mt-4 flex items-start gap-2.5 rounded-[2px] border border-bad/25 bg-bad-soft px-3.5 py-3 text-[13px] leading-relaxed text-bad"
            >
              <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{actionError}</span>
            </div>
          ) : null}

          <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={() => setConfirm(null)}
              disabled={actionBusy}
              className="btn btn-outline h-10 px-4"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={runConfirm}
              disabled={actionBusy}
              className={cx("btn h-10 px-5", confirm.type === "rotate" ? "btn-primary" : "btn-danger")}
            >
              {actionBusy ? (
                <>
                  <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
                  {confirm.type === "revoke" ? "Revoking…" : confirm.type === "rotate" ? "Rotating…" : "Deleting…"}
                </>
              ) : confirm.type === "revoke" ? (
                <>
                  <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                  Revoke key
                </>
              ) : confirm.type === "rotate" ? (
                <>
                  <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
                  Rotate key
                </>
              ) : (
                <>
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Delete forever
                </>
              )}
            </button>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
