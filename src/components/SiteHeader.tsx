"use client";

// Marketing/app header with auth-aware actions and a mobile drawer.

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowRight, Menu, X } from "lucide-react";
import { Logo } from "./Logo";
import { cx } from "@/lib/format";
import type { AuthUser } from "@/lib/dto";

const NAV = [
  { href: "/playground", label: "Playground" },
  { href: "/docs", label: "Docs" },
  { href: "/docs/models", label: "Models" },
  { href: "/#pricing", label: "Pricing" },
];

function isActive(pathname: string, href: string): boolean {
  if (href.startsWith("/#")) return false;
  if (href === "/docs") {
    return pathname === "/docs" || (pathname.startsWith("/docs/") && pathname !== "/docs/models");
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function SiteHeader({ user }: { user: AuthUser | null }) {
  const pathname = usePathname() || "/";
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);

  return (
    <header className="sticky top-0 z-40 border-b border-line/80 bg-paper/85 backdrop-blur-xl">
      <div className="wrap flex h-16 items-center justify-between gap-4">
        <div className="flex items-center gap-7">
          <Logo />
          <nav className="hidden items-center gap-0.5 md:flex" aria-label="Main">
            {NAV.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className={cx(
                  "rounded-full px-3 py-2 text-[13.5px] transition",
                  isActive(pathname, item.href)
                    ? "bg-ink/[0.055] font-medium text-ink"
                    : "text-muted hover:bg-ink/[0.04] hover:text-ink",
                )}
              >
                {item.label}
              </Link>
            ))}
          </nav>
        </div>

        <div className="hidden items-center gap-2 md:flex">
          {user ? (
            <>
              <Link href="/playground" className="btn btn-ghost h-9 px-3.5">
                Playground
              </Link>
              <Link href="/dashboard" className="btn btn-primary h-9 px-4">
                Dashboard
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-accent text-[10px] font-semibold text-white">
                  {user.name.trim().charAt(0).toUpperCase()}
                </span>
              </Link>
            </>
          ) : (
            <>
              <Link href="/login" className="btn btn-ghost h-9 px-3.5">
                Sign in
              </Link>
              <Link href="/signup" className="btn btn-primary h-9 px-4">
                Get API key
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </>
          )}
        </div>

        <button
          type="button"
          className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-ink-soft transition hover:bg-ink/5 md:hidden"
          aria-label={open ? "Close menu" : "Open menu"}
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
        >
          {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {open ? (
        <div className="border-t border-line bg-paper/97 px-5 pt-3 pb-5 backdrop-blur-xl md:hidden">
          <nav className="flex flex-col" aria-label="Mobile">
            {NAV.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={close}
                className={cx(
                  "rounded-xl px-3 py-2.5 text-[15px] transition",
                  isActive(pathname, item.href) ? "bg-ink/5 font-medium text-ink" : "text-ink-soft hover:bg-ink/5",
                )}
              >
                {item.label}
              </Link>
            ))}
          </nav>
          <div className="mt-3 flex flex-col gap-2 border-t border-line pt-4">
            {user ? (
              <>
                <Link href="/dashboard" onClick={close} className="btn btn-primary h-11 w-full">
                  Open dashboard
                </Link>
                <Link href="/playground" onClick={close} className="btn btn-outline h-11 w-full">
                  Playground
                </Link>
              </>
            ) : (
              <>
                <Link href="/signup" onClick={close} className="btn btn-primary h-11 w-full">
                  Get your API key
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
                <Link href="/login" onClick={close} className="btn btn-outline h-11 w-full">
                  Sign in
                </Link>
              </>
            )}
          </div>
        </div>
      ) : null}
    </header>
  );
}
