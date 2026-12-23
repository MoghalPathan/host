"use client";

// Documentation navigation, grouped by section and responsive on mobile; opens the ⌘K palette for search.

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown, Search } from "lucide-react";
import { StatusPill } from "@/components/StatusPill";
import { openCommandPalette } from "@/components/CommandPalette";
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
      { href: "/v1/openapi.json", label: "OpenAPI spec", external: true },
    ],
  },
  {
    label: "Guides",
    items: [{ href: "/docs/training", label: "Train it yourself" }],
  },
  {
    label: "Platform",
    items: [
      { href: "/playground", label: "Playground" },
      { href: "/dashboard", label: "Dashboard" },
      { href: "/showcase", label: "Showcase" },
      { href: "/status", label: "Mission Control" },
      { href: "/changelog", label: "Changelog" },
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
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            className="flex min-w-0 flex-1 cursor-pointer items-center justify-between rounded-[2px] border border-line-2 bg-panel px-4 py-3 text-left text-[13px] font-medium tracking-[0.04em] text-ink"
          >
            <span className="truncate">
              <span className="text-muted">Docs / </span>
              {current?.label ?? "Browse docs"}
            </span>
            <ChevronDown className={cx("h-4 w-4 shrink-0 text-muted transition", open && "rotate-180")} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={openCommandPalette}
            aria-label="Search docs"
            className="flex h-[42px] w-[42px] shrink-0 cursor-pointer items-center justify-center rounded-[2px] border border-line-2 bg-panel text-muted transition hover:text-ink"
          >
            <Search className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        {open ? (
          <nav aria-label="Docs" className="mt-2 space-y-5 rounded-[2px] border border-line-2 bg-panel p-4">
            {GROUPS.map((group) => (
              <div key={group.label}>
                <p className="font-mono text-[10px] tracking-[0.2em] text-muted-2 uppercase">{group.label}</p>
                <ul className="mt-2 space-y-0.5">
                  {group.items.map((item) => {
                    const active = pathname === item.href;
                    const className = cx(
                      "block border-l-2 px-3 py-2 text-[13.5px] transition",
                      active
                        ? "border-white bg-white/[0.05] font-medium text-ink"
                        : "border-transparent text-muted hover:bg-white/[0.03] hover:text-ink",
                    );
                    return (
                      <li key={item.href}>
                        {item.external ? (
                          <a
                            href={item.href}
                            target="_blank"
                            rel="noreferrer"
                            onClick={() => setOpen(false)}
                            className={className}
                          >
                            {item.label}
                            <span aria-hidden="true"> ↗</span>
                          </a>
                        ) : (
                          <Link
                            href={item.href}
                            onClick={() => setOpen(false)}
                            aria-current={active ? "page" : undefined}
                            className={className}
                          >
                            {item.label}
                          </Link>
                        )}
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
      <aside className="hidden w-[240px] shrink-0 lg:block">
        <div className="sticky top-24">
          <button
            type="button"
            onClick={openCommandPalette}
            aria-label="Search docs"
            className="mb-7 flex w-full cursor-pointer items-center justify-between gap-2 rounded-[2px] border border-line-2 bg-panel px-3 py-2.5 text-left text-[12.5px] text-muted transition hover:border-white/30 hover:text-ink"
          >
            <span className="flex items-center gap-2">
              <Search className="h-3.5 w-3.5" aria-hidden="true" />
              Search docs…
            </span>
            <span className="kbd">⌘K</span>
          </button>

          <nav aria-label="Docs" className="space-y-7">
            {GROUPS.map((group) => (
              <div key={group.label}>
                <p className="px-3 font-mono text-[10px] tracking-[0.2em] text-muted-2 uppercase">{group.label}</p>
                <ul className="mt-2 space-y-0.5">
                  {group.items.map((item) => {
                    const active = pathname === item.href;
                    const className = cx(
                      "block border-l-2 px-3 py-1.5 text-[13px] transition",
                      active
                        ? "border-white bg-white/[0.05] font-medium text-ink"
                        : "border-transparent text-muted hover:bg-white/[0.03] hover:text-ink",
                    );
                    return (
                      <li key={item.href}>
                        {item.external ? (
                          <a href={item.href} target="_blank" rel="noreferrer" className={className}>
                            {item.label}
                            <span aria-hidden="true"> ↗</span>
                          </a>
                        ) : (
                          <Link
                            href={item.href}
                            aria-current={active ? "page" : undefined}
                            className={className}
                          >
                            {item.label}
                          </Link>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </nav>

          <div className="mt-8 rounded-[2px] border border-line bg-panel p-3.5">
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
