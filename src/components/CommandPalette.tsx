"use client";

// Global ⌘K command palette: fast keyboard navigation across docs, console and marketing pages.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, CornerDownLeft, FileText, House, KeyRound, Search, Terminal, X } from "lucide-react";
import { cx } from "@/lib/format";

interface Entry {
  title: string;
  hint: string;
  href: string;
  group: "Docs" | "Platform" | "Console" | "Account";
  keywords: string;
}

const ENTRIES: Entry[] = [
  { title: "Documentation", hint: "Overview, quickstart and endpoint map", href: "/docs", group: "Docs", keywords: "docs intro start quickstart reference" },
  { title: "Quickstart", hint: "First request with curl", href: "/docs#quickstart", group: "Docs", keywords: "curl first request example key" },
  { title: "Authentication", hint: "API keys, Bearer headers, rotating keys", href: "/docs/authentication", group: "Docs", keywords: "bearer key header rotate revoke 401 authorization" },
  { title: "Generate text", hint: "POST /v1/generations reference", href: "/docs/generations", group: "Docs", keywords: "generate generations prompt max_new_tokens temperature top_k streaming finish_reason" },
  { title: "Tokenize", hint: "POST /v1/tokenize and byte-level BPE", href: "/docs/tokenize", group: "Docs", keywords: "tokenize tokens bpe vocabulary ids" },
  { title: "Models & model card", hint: "QrioSera-1 specs, training and limits", href: "/docs/models", group: "Docs", keywords: "model card qriosera-1 parameters context tinystories architecture" },
  { title: "Rate limits", hint: "20 req/min per key, 2,000 req/day", href: "/docs/rate-limits", group: "Docs", keywords: "429 rate limit quota retry-after window headers" },
  { title: "Errors", hint: "Error envelope, codes and HTTP statuses", href: "/docs/errors", group: "Docs", keywords: "error codes 400 401 404 429 500 504 invalid_request" },
  { title: "Examples", hint: "Python, Node.js, browser and curl clients", href: "/docs/examples", group: "Docs", keywords: "python javascript node curl snippet retry" },
  { title: "Train it yourself", hint: "Train QrioSera-1, serve it and connect the platform", href: "/docs/training", group: "Docs", keywords: "train training tinystories tokenizer data prepare setup pip train.py checkpoints uvicorn self-host local generate" },
  { title: "Live demo", hint: "Try QrioSera-1 without an account", href: "/#demo", group: "Platform", keywords: "demo try story prompt" },
  { title: "Pricing", hint: "Free during beta, open weights", href: "/#pricing", group: "Platform", keywords: "price free beta cost self-host apache" },
  { title: "FAQ", hint: "Common questions answered plainly", href: "/#faq", group: "Platform", keywords: "questions help faq chatgpt streaming stored" },
  { title: "Mission Control", hint: "Platform status, latency and service stats", href: "/status", group: "Platform", keywords: "status uptime health operational mission control latency" },
  { title: "Showcase", hint: "Official examples and community stories", href: "/showcase", group: "Platform", keywords: "showcase gallery stories community published examples official" },
  { title: "Model & training", hint: "Architecture, pipeline and the live GitHub repository", href: "/model", group: "Platform", keywords: "model training repository github qriosera-1 architecture tokenizer commits weights" },
  { title: "Changelog", hint: "What shipped, release by release", href: "/changelog", group: "Platform", keywords: "changelog updates releases news version" },
  { title: "Playground", hint: "Generate stories with full parameter controls", href: "/playground", group: "Console", keywords: "playground generate story parameters temperature top_k publish" },
  { title: "Dashboard overview", hint: "Account summary and recent requests", href: "/dashboard", group: "Console", keywords: "dashboard overview console usage recent" },
  { title: "API keys", hint: "Create, rotate, revoke and delete keys", href: "/dashboard/keys", group: "Console", keywords: "keys api key create rotate revoke delete secret" },
  { title: "Usage", hint: "Requests, tokens, latency and CSV export", href: "/dashboard/usage", group: "Console", keywords: "usage logs tokens latency csv export chart" },
  { title: "Settings", hint: "Profile name, password and account deletion", href: "/dashboard/settings", group: "Console", keywords: "settings account profile password name delete" },
  { title: "Sign in", hint: "Access your console", href: "/login", group: "Account", keywords: "login sign in" },
  { title: "Create account", hint: "Get a free API key", href: "/signup", group: "Account", keywords: "signup register create account api key free" },
];

const GROUP_ORDER: Entry["group"][] = ["Docs", "Platform", "Console", "Account"];

function groupIcon(group: Entry["group"]) {
  if (group === "Docs") return FileText;
  if (group === "Console") return Terminal;
  if (group === "Account") return KeyRound;
  return House;
}

/** Opens the palette from anywhere: window.dispatchEvent(new Event("qs:command")). */
export function openCommandPalette() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event("qs:command"));
}

export function CommandPalette() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const close = useCallback(() => {
    setOpen(false);
    setQuery("");
    setCursor(0);
  }, []);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((v) => !v);
        setQuery("");
        setCursor(0);
      } else if (e.key === "Escape") {
        setOpen(false);
      }
    }
    function onOpen() {
      setOpen(true);
      setQuery("");
      setCursor(0);
    }
    window.addEventListener("keydown", onKey);
    window.addEventListener("qs:command", onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("qs:command", onOpen);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const t = setTimeout(() => inputRef.current?.focus(), 20);
    return () => {
      document.body.style.overflow = prev;
      clearTimeout(t);
    };
  }, [open]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return ENTRIES;
    const terms = q.split(/\s+/).filter(Boolean);
    return ENTRIES.filter((entry) => {
      const haystack = `${entry.title} ${entry.hint} ${entry.group} ${entry.keywords}`.toLowerCase();
      return terms.every((term) => haystack.includes(term));
    });
  }, [query]);

  const grouped = useMemo(
    () =>
      GROUP_ORDER.map((group) => ({
        group,
        items: results.filter((entry) => entry.group === group),
      })).filter((g) => g.items.length > 0),
    [results],
  );

  const flat = useMemo(() => grouped.flatMap((g) => g.items), [grouped]);

  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>(`[data-index="${cursor}"]`);
    el?.scrollIntoView({ block: "nearest" });
  }, [cursor]);

  function go(entry: Entry | undefined) {
    if (!entry) return;
    close();
    router.push(entry.href);
  }

  function onInputKey(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setCursor((c) => (flat.length === 0 ? 0 : (c + 1) % flat.length));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setCursor((c) => (flat.length === 0 ? 0 : (c - 1 + flat.length) % flat.length));
    } else if (e.key === "Enter") {
      e.preventDefault();
      go(flat[cursor]);
    }
  }

  if (!open) return null;

  let runningIndex = -1;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-start justify-center px-4 pt-[12vh] sm:pt-[16vh]"
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
    >
      <button
        type="button"
        aria-label="Close search"
        onClick={close}
        className="absolute inset-0 cursor-default bg-black/75 backdrop-blur-[3px]"
      />
      <div className="relative w-full max-w-[620px] animate-fade-up overflow-hidden rounded-[2px] border border-white/15 bg-[#0b0c0f] shadow-[0_40px_120px_-20px_rgba(0,0,0,0.95)]">
        <div className="flex items-center gap-3 border-b border-line px-4">
          <Search className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setCursor(0);
            }}
            onKeyDown={onInputKey}
            role="combobox"
            aria-expanded="true"
            aria-controls="qs-command-list"
            aria-autocomplete="list"
            placeholder="Search docs, pages and console…"
            className="h-14 w-full bg-transparent text-[15px] text-ink outline-none placeholder:text-muted-2"
          />
          <button
            type="button"
            onClick={close}
            aria-label="Close"
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-[2px] text-muted transition hover:bg-white/[0.06] hover:text-ink"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div ref={listRef} id="qs-command-list" role="listbox" className="scroll-thin max-h-[54vh] overflow-y-auto p-2">
          {flat.length === 0 ? (
            <p className="px-4 py-10 text-center text-[13.5px] text-muted">
              No matches for “{query}”. Try “rate limits”, “keys”, “showcase” or “export”.
            </p>
          ) : (
            grouped.map(({ group, items }) => (
              <div key={group} className="mb-1 last:mb-0">
                <p className="px-3 pt-2 pb-1.5 font-mono text-[10px] tracking-[0.2em] text-muted-2 uppercase">
                  {group}
                </p>
                <ul>
                  {items.map((entry) => {
                    runningIndex += 1;
                    const index = runningIndex;
                    const active = index === cursor;
                    const Icon = groupIcon(group);
                    return (
                      <li key={entry.href + entry.title}>
                        <button
                          type="button"
                          role="option"
                          aria-selected={active}
                          data-index={index}
                          onMouseMove={() => setCursor(index)}
                          onClick={() => go(entry)}
                          className={cx(
                            "flex w-full cursor-pointer items-center gap-3 rounded-[2px] px-3 py-2.5 text-left transition",
                            active ? "bg-white/[0.08]" : "hover:bg-white/[0.04]",
                          )}
                        >
                          <Icon
                            className={cx("h-4 w-4 shrink-0", active ? "text-ink" : "text-muted-2")}
                            aria-hidden="true"
                          />
                          <span className="min-w-0 flex-1">
                            <span className={cx("block truncate text-[14px] font-medium", active ? "text-ink" : "text-ink-soft")}>
                              {entry.title}
                            </span>
                            <span className="block truncate text-[12px] text-muted">{entry.hint}</span>
                          </span>
                          <ArrowRight
                            className={cx(
                              "h-3.5 w-3.5 shrink-0 transition",
                              active ? "text-ink opacity-100" : "opacity-0",
                            )}
                            aria-hidden="true"
                          />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))
          )}
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-line px-4 py-2.5 font-mono text-[10.5px] text-muted-2">
          <span className="flex items-center gap-1.5">
            <span className="kbd">↑</span>
            <span className="kbd">↓</span>
            navigate
            <span className="kbd ml-2">
              <CornerDownLeft className="h-3 w-3" aria-hidden="true" />
            </span>
            open
          </span>
          <span className="flex items-center gap-1.5">
            <span className="kbd">esc</span>
            close
          </span>
        </div>
      </div>
    </div>
  );
}
