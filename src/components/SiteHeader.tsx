"use client";

// Fixed mission-style header: transparent over the landing hero, solid on scroll; auth-aware
// actions, ⌘K search trigger and a full-screen mobile menu.

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowRight, Menu, Search, X } from "lucide-react";
import { Logo } from "./Logo";
import { openCommandPalette } from "./CommandPalette";
import { cx } from "@/lib/format";
import type { AuthUser } from "@/lib/dto";

const NAV = [
  { href: "/playground", label: "Playground" },
  { href: "/docs", label: "Docs" },
  { href: "/showcase", label: "Showcase" },
  { href: "/status", label: "Status" },
  { href: "/changelog", label: "Changelog" },
];

function isActive(pathname: string, href: string): boolean {
  if (href === "/docs") return pathname === "/docs" || pathname.startsWith("/docs/");
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function SiteHeader({ user }: { user: AuthUser | null }) {
  const pathname = usePathname() || "/";
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const close = () => setOpen(false);

  useEffect(() => {
    function onScroll() {
      setScrolled(window.scrollY > 24);
    }
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const overlay = pathname === "/" && !scrolled && !open;

  return (
    <header
      className={cx(
        "fixed inset-x-0 top-0 z-50 transition-colors duration-300",
        overlay
          ? "border-b border-transparent bg-gradient-to-b from-black/70 to-transparent"
          : "border-b border-white/10 bg-paper/85 backdrop-blur-xl",
      )}
    >
      <div className="wrap flex h-16 items-center justify-between gap-4">
        <div className="flex items-center gap-8">
          <Logo />
          <nav className="hidden items-center gap-7 lg:flex" aria-label="Main">
            {NAV.map((item) => {
              const active = isActive(pathname, item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cx(
                    "relative py-1.5 text-[11px] font-semibold tracking-[0.2em] uppercase transition",
                    active ? "text-white" : "text-white/60 hover:text-white",
                  )}
                >
                  {item.label}
                  {active ? (
                    <span className="absolute inset-x-0 -bottom-[3px] h-px bg-white" aria-hidden="true" />
                  ) : null}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="hidden items-center gap-2 lg:flex">
          <button
            type="button"
            onClick={openCommandPalette}
            className="mr-2 inline-flex h-9 cursor-pointer items-center gap-2 rounded-[2px] border border-white/10 bg-white/[0.03] px-3 text-[11px] tracking-[0.12em] text-white/50 uppercase transition hover:border-white/25 hover:text-white"
            aria-label="Search docs and pages"
          >
            <Search className="h-3.5 w-3.5" aria-hidden="true" />
            Search
            <span className="kbd ml-1">⌘K</span>
          </button>
          {user ? (
            <>
              <Link href="/playground" className="btn btn-ghost h-9 px-3.5">
                Playground
              </Link>
              <Link href="/dashboard" className="btn btn-primary h-9 px-4">
                Dashboard
                <span className="flex h-5 w-5 items-center justify-center rounded-[2px] bg-black text-[10px] font-semibold text-white">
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
          className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-[2px] text-white transition hover:bg-white/10 lg:hidden"
          aria-label={open ? "Close menu" : "Open menu"}
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
        >
          {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {open ? (
        <div className="fixed inset-x-0 top-16 bottom-0 z-40 flex flex-col justify-between overflow-y-auto border-t border-white/10 bg-paper px-5 pt-4 pb-8 lg:hidden">
          <nav className="flex flex-col" aria-label="Mobile">
            {NAV.map((item, i) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={close}
                className={cx(
                  "flex items-center justify-between border-b border-white/[0.08] py-4 font-display text-[28px] leading-none font-semibold tracking-[0.03em] uppercase transition",
                  isActive(pathname, item.href) ? "text-white" : "text-white/70 hover:text-white",
                )}
              >
                {item.label}
                <span className="font-mono text-[10px] font-normal tracking-[0.2em] text-white/35">
                  0{i + 1}
                </span>
              </Link>
            ))}
          </nav>
          <div className="mt-8 flex flex-col gap-2">
            <button
              type="button"
              onClick={() => {
                close();
                setTimeout(openCommandPalette, 60);
              }}
              className="btn btn-outline h-11 w-full"
            >
              <Search className="h-4 w-4" aria-hidden="true" />
              Search docs &amp; pages
            </button>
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
