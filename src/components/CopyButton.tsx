"use client";

// Clipboard button with a textarea fallback for non-secure contexts.

import { useEffect, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";
import { cx } from "@/lib/format";

export function CopyButton({
  value,
  label = "Copy",
  copiedLabel = "Copied",
  className,
  variant = "dark",
  iconOnly = false,
  title,
}: {
  value: string;
  label?: string;
  copiedLabel?: string;
  className?: string;
  variant?: "dark" | "light" | "bare";
  iconOnly?: boolean;
  title?: string;
}) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  async function copy() {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
      } else {
        throw new Error("clipboard unavailable");
      }
    } catch {
      // Fallback for non-secure contexts.
      const ta = document.createElement("textarea");
      ta.value = value;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.top = "-1000px";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand("copy");
      } catch {
        /* ignore */
      }
      ta.remove();
    }
    setCopied(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 1800);
  }

  const base =
    "inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-[2px] font-mono text-[11px] transition disabled:opacity-50";
  const variants: Record<string, string> = {
    dark: "border border-white/10 bg-white/[0.06] px-2.5 py-1.5 text-night-muted hover:bg-white/[0.12] hover:text-white",
    light: "border border-line-2 bg-panel-2 px-2.5 py-1.5 text-muted hover:border-white/30 hover:text-ink",
    bare: "p-1.5 text-muted hover:bg-white/[0.06] hover:text-ink",
  };

  return (
    <button
      type="button"
      onClick={copy}
      title={title ?? label}
      aria-label={title ?? label}
      className={cx(base, variants[variant], iconOnly && (variant === "bare" ? "" : "px-2"), className)}
    >
      {copied ? <Check className="h-3.5 w-3.5 text-good" /> : <Copy className="h-3.5 w-3.5" />}
      {iconOnly ? null : <span>{copied ? copiedLabel : label}</span>}
    </button>
  );
}
