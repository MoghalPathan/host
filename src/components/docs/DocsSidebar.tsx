"use client";

// Documentation navigation, grouped by section and responsive on mobile.

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown } from "lucide-react";
import { StatusPill } from "@/components/StatusPill";
import { cx } from "@/lib/format";

interface NavItem {
  href: string;
  label: string;
  external?: boolean;
}

const GROUPS: Array<{ label: string; items: NavItem[] }> = [
  {
    label: "Getting started",
    items: [
      { href: "/docs", label: "Introduction" },
      { href: "/docs/authentication", label: "Authentication" },
    ],
  },
  {
    label: "API reference",
    items: [
      { href: "/docs/generations", label: "Generate text" },
      { href: "/docs/tokenize", label: "Tokenize" },
      { href: "/docs/models", label: "Models" },
      { href: "/docs/rate-limits", label: "Rate limits" },
      { href: "/docs/errors", label: "Errors" },
      { href: "/docs/examples", label: "Examples" },
    ],
  },
  {
    label: "Platform",
    items: [
      { href: "/playground", label: "Playground" },
      { href: "/dashboard", label: "Dashboard" },
      { href: "/api/status", label: "Status JSON", external: true },
    ],
  },
];

export function DocsSidebar() {
  const pathname = usePathname() || "/docs";
  const [open, setOpen] = useState(false);
  const flat = GROUPS.flatMap((g) => g.items);
  const current = flat.find((item) => item.href === pathname);

  return (
    <>
      {/* Mobile menu */}
      <div className="lg:hidden">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="flex w-full cursor-pointer items-center justify-between rounded-xl border border-line bg-white px-4 py-3 text-left text-[14px] font-medium text-ink shadow-sm"
        >
          <span>
            <span className="text-muted">Docs / </span>
            {current?.label ?? "Browse docs"}
          </span>
          <ChevronDown className={cx("h-4 w-4 text-muted transition", open && "rotate-180")} aria-hidden="true" />
        </button>
        {open ? (
          <nav
            aria-label="Docs"
            className="mt-2 space-y-5 rounded-xl border border-line bg-white p-4 shadow-[var(--shadow-card)]"
          >
            {GROUPS.map((group) => (
              <div key={group.label}>
                <p className="font-mono text-[10.5px] tracking-[0.14em] text-muted uppercase">{group.label}</p>
                <ul className="mt-2 space-y-0.5">
                  {group.items.map((item) => {
                    const active = pathname === item.href;
                    return (
                      <li key={item.href}>
                        <Link
                          href={item.href}
                          onClick={() => setOpen(false)}
                          aria-current={active ? "page" : undefined}
                          className={cx(
                            "block rounded-lg px-3 py-2 text-[14px] transition",
                            active ? "bg-ink/[0.06] font-medium text-ink" : "text-muted hover:bg-ink/[0.035] hover:text-ink",
                          )}
                        >
                          {item.label}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </nav>
        ) : null}
      </div>

      {/* Desktop sidebar */}
      <aside className="hidden w-[228px] shrink-0 lg:block">
        <div className="sticky top-24">
          <nav aria-label="Docs" className="space-y-6">
            {GROUPS.map((group) => (
              <div key={group.label}>
                <p className="px-3 font-mono text-[10.5px] tracking-[0.14em] text-muted uppercase">{group.label}</p>
                <ul className="mt-2 space-y-0.5">
                  {group.items.map((item) => {
                    const active = pathname === item.href;
                    return (
                      <li key={item.href}>
                        <Link
                          href={item.href}
                          aria-current={active ? "page" : undefined}
                          className={cx(
                            "block rounded-lg px-3 py-1.5 text-[13.5px] transition",
                            active
                              ? "bg-ink/[0.06] font-medium text-ink"
                              : "text-muted hover:bg-ink/[0.035] hover:text-ink",
                          )}
                        >
                          {item.label}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </nav>

          <div className="mt-8 rounded-xl border border-line bg-white/70 p-3.5">
            <StatusPill />
            <p className="mt-2 text-[11.5px] leading-relaxed text-muted">
              QrioSera-1 upstream ·{" "}
              <a
                href="/api/status"
                target="_blank"
                rel="noreferrer"
                className="font-mono text-[11px] text-accent-deep hover:underline"
              >
                /api/status
              </a>
            </p>
          </div>
        </div>
      </aside>
    </>
  );
}
