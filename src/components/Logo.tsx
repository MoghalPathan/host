// Brand emblem and swept wordmark used by the header, footer, auth panel and favicon source.
// The wordmark is a custom SVG: condensed uppercase letters with the Q's tail drawn out as
// a long trajectory stroke that sweeps underneath the word and tapers past the final letter.

import Link from "next/link";
import { cx } from "@/lib/format";

/** The QrioSera emblem: a ring with a tapered trajectory slicing out of its lower right. */
export function LogoMark({ className, onDark = false }: { className?: string; onDark?: boolean }) {
  return (
    <svg
      viewBox="0 0 40 40"
      className={cx("shrink-0", onDark ? "text-white" : "text-ink", className)}
      aria-hidden="true"
    >
      <circle cx="18" cy="18.5" r="12" fill="none" stroke="currentColor" strokeWidth="2.6" />
      <path d="M14.5 30.5C22 25.6 29.4 17 37.5 3.5 33 16.5 27 26.6 19.5 35.2Z" fill="currentColor" />
    </svg>
  );
}

/** Full wordmark: QRIOSERA set in condensed display type with the sweeping trajectory stroke. */
export function LogoWordmark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 222 46" className={cx("h-7 w-auto shrink-0", className)} aria-hidden="true">
      <text
        x="0"
        y="30"
        textLength="170"
        lengthAdjust="spacingAndGlyphs"
        fontSize="38"
        fontWeight="700"
        fill="currentColor"
        style={{ fontFamily: "var(--font-display)", letterSpacing: "0.01em" }}
      >
        QRIOSERA
      </text>
      <path
        d="M21 32.6C68 41.2 126 41.6 165 31.2 186 25.4 201 16.2 214 2.6 206.5 16 190 27.4 165.5 34.8 126 45.6 68 45.8 22.5 36.6Z"
        fill="currentColor"
      />
    </svg>
  );
}

export function Logo({
  href = "/",
  className,
  onDark = false,
  showPlatform = true,
}: {
  href?: string;
  className?: string;
  onDark?: boolean;
  showPlatform?: boolean;
}) {
  return (
    <Link
      href={href}
      aria-label="QrioSera home"
      className={cx("group inline-flex items-center gap-3", onDark ? "text-white" : "text-ink", className)}
    >
      <LogoWordmark className="h-[28px] transition-opacity group-hover:opacity-80" />
      {showPlatform ? (
        <span className="hidden border-l border-white/20 pl-3 font-mono text-[9px] leading-[1.5] tracking-[0.24em] text-muted uppercase sm:inline-block">
          Platform
        </span>
      ) : null}
    </Link>
  );
}
