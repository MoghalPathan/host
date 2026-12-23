"use client";

// Code surface with filename chrome, copy action and highlighted tokens.

import { HighlightedCode } from "./HighlightedCode";
import { CopyButton } from "./CopyButton";
import { cx } from "@/lib/format";
import type { CodeLang } from "@/lib/highlight";

/** Dark code block with a filename bar and a copy button. */
export function CodeBlock({
  code,
  lang = "bash",
  filename,
  className,
  compact = false,
  elevated = false,
}: {
  code: string;
  lang?: CodeLang;
  filename?: string;
  className?: string;
  compact?: boolean;
  elevated?: boolean;
}) {
  return (
    <div
      className={cx(
        "group relative overflow-hidden rounded-[2px] border border-night-line bg-night text-night-text",
        elevated && "shadow-[var(--shadow-float)]",
        className,
      )}
    >
      {filename ? (
        <div className="flex items-center justify-between gap-3 border-b border-night-line/80 bg-night-2/60 py-2 pr-2 pl-4">
          <span className="truncate font-mono text-[11px] text-night-muted">{filename}</span>
          <CopyButton value={code} variant="dark" />
        </div>
      ) : (
        <div className="absolute top-2.5 right-2.5 z-10">
          <CopyButton value={code} variant="dark" />
        </div>
      )}
      <pre
        tabIndex={0}
        aria-label={filename ? `${filename} code` : "Code example"}
        className={cx(
          "scroll-thin overflow-x-auto font-mono leading-[1.75] text-night-text",
          compact ? "p-4 pr-24 text-[12px]" : "p-4 pr-24 text-[12.5px] sm:p-5 sm:pr-24",
        )}
      >
        <code>
          <HighlightedCode code={code} lang={lang} />
        </code>
      </pre>
    </div>
  );
}
