"use client";

// Accessible tabbed code examples; tabs are buttons and panels are labelled.

import { useState } from "react";
import { CopyButton } from "./CopyButton";
import { HighlightedCode } from "./HighlightedCode";
import { cx } from "@/lib/format";
import type { CodeLang } from "@/lib/highlight";

export interface CodeTab {
  id: string;
  label: string;
  lang: CodeLang;
  code: string;
}

/** Dark, tabbed code panel (cURL / Python / JavaScript / Response…). */
export function CodeTabs({ tabs, className }: { tabs: CodeTab[]; className?: string }) {
  const [activeId, setActiveId] = useState(tabs[0]?.id ?? "");
  const active = tabs.find((t) => t.id === activeId) ?? tabs[0];
  if (!active) return null;

  return (
    <div
      className={cx(
        "overflow-hidden rounded-[2px] border border-night-line bg-night text-night-text shadow-[var(--shadow-float)]",
        className,
      )}
    >
      <div className="flex items-center justify-between gap-2 border-b border-night-line/80 bg-night-2/70 py-2 pr-2.5 pl-2.5">
        <div className="scroll-thin flex min-w-0 items-center gap-0.5 overflow-x-auto" role="tablist" aria-label="Code examples">
          {tabs.map((tab) => {
            const selected = tab.id === active.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setActiveId(tab.id)}
                className={cx(
                  "cursor-pointer rounded-[2px] px-3 py-1.5 font-mono text-[11px] tracking-[0.06em] whitespace-nowrap uppercase transition",
                  selected
                    ? "bg-white text-black"
                    : "text-night-muted hover:bg-white/[0.06] hover:text-white",
                )}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
        <CopyButton value={active.code} variant="dark" className="shrink-0" />
      </div>
      <pre
        tabIndex={0}
        aria-label={`${active.label} example`}
        className="scroll-thin max-h-[440px] overflow-auto p-4 font-mono text-[12.5px] leading-[1.78] sm:p-5"
      >
        <code>
          <HighlightedCode code={active.code} lang={active.lang} />
        </code>
      </pre>
    </div>
  );
}
