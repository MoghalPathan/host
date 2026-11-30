// Brand mark and wordmark used by the header, footer, auth panel and favicon source.

import Link from "next/link";
import { cx } from "@/lib/format";

/** The QrioSera monogram: a "Q" ring with an electric-blue tail. */
export function LogoMark({ className, onDark = false }: { className?: string; onDark?: boolean }) {
  return (
    <svg viewBox="0 0 32 32" className={cx("shrink-0", className)} aria-hidden="true">
      <rect width="32" height="32" rx="9" fill={onDark ? "#faf9f6" : "#161614"} />
      <circle cx="15.6" cy="15.4" r="6.3" fill="none" stroke={onDark ? "#161614" : "#faf9f6"} strokeWidth="2.4" />
      <path
        d="M19.1 19.2 23.6 23.6"
        stroke={onDark ? "#2f6fed" : "#5b90ff"}
        strokeWidth="2.8"
        strokeLinecap="round"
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
      className={cx("inline-flex items-center gap-2.5 rounded-lg", className)}
    >
      <LogoMark className="h-7 w-7" onDark={onDark} />
      <span
        className={cx(
          "text-[17px] font-semibold tracking-[-0.035em]",
          onDark ? "text-white" : "text-ink",
        )}
      >
        QrioSera
      </span>
      {showPlatform ? (
        <span
          className={cx(
            "hidden rounded-full border px-2 py-[3px] font-mono text-[9px] tracking-[0.14em] uppercase sm:inline-block",
            onDark ? "border-white/15 text-white/55" : "border-line-2 text-muted",
          )}
        >
          Platform
        </span>
      ) : null}
    </Link>
  );
}
