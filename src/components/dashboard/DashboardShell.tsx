"use client";

// Dashboard chrome: sidebar, mobile drawer, account footer and sign-out.

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ArrowUpRight,
  BookOpen,
  Boxes,
  ChartNoAxesColumn,
  FlaskConical,
  House,
  KeyRound,
  LayoutDashboard,
  LoaderCircle,
  LogOut,
  Menu,
  Settings,
  Telescope,
  X,
} from "lucide-react";
import { Logo } from "@/components/Logo";
import { openCommandPalette } from "@/components/CommandPalette";
import type { AuthUser } from "@/lib/dto";
import { cx } from "@/lib/format";

interface NavItem {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  external?: boolean;
}

const CONSOLE_NAV: NavItem[] = [
  { href: "/dashboard", label: "Overview", icon: LayoutDashboard },
  { href: "/dashboard/keys", label: "API keys", icon: KeyRound },
  { href: "/dashboard/usage", label: "Usage", icon: ChartNoAxesColumn },
  { href: "/dashboard/settings", label: "Settings", icon: Settings },
];

const EXPLORE_NAV: NavItem[] = [
  { href: "/playground", label: "Playground", icon: FlaskConical },
  { href: "/docs", label: "Documentation", icon: BookOpen },
  { href: "/docs/models", label: "Model card", icon: Boxes },
  { href: "/showcase", label: "Showcase", icon: Telescope },
  { href: "/", label: "Home", icon: House },
];

function isActive(pathname: string, href: string): boolean {
  if (href === "/dashboard") return pathname === "/dashboard";
  if (href === "/docs") return pathname === "/docs" || (pathname.startsWith("/docs/") && pathname !== "/docs/models");
  return pathname === href || pathname.startsWith(`${href}/`);
}

function SidebarContent({
  pathname,
  user,
  loggingOut,
  onLogout,
  onNavigate,
}: {
  pathname: string;
  user: AuthUser;
  loggingOut: boolean;
  onLogout: () => void;
  onNavigate?: () => void;
}) {
  const initial = user.name.trim().charAt(0).toUpperCase() || "Q";

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-16 shrink-0 items-center border-b border-line px-5" onClick={onNavigate}>
        <Logo href="/dashboard" />
      </div>

      <nav aria-label="Dashboard" className="scroll-thin min-h-0 flex-1 overflow-y-auto px-3 py-5">
        <p className="px-3 font-mono text-[10px] tracking-[0.2em] text-muted-2 uppercase">Console</p>
        <ul className="mt-2 space-y-0.5">
          {CONSOLE_NAV.map((item) => {
            const active = isActive(pathname, item.href);
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  onClick={onNavigate}
                  aria-current={active ? "page" : undefined}
                  className={cx(
                    "flex items-center gap-2.5 rounded-[2px] px-3 py-2 text-[13px] transition",
                    active
                      ? "bg-ink font-semibold tracking-[0.03em] text-paper uppercase"
                      : "text-ink-soft hover:bg-white/[0.05] hover:text-ink",
                  )}
                >
                  <item.icon className={cx("h-4 w-4 shrink-0", active ? "text-paper" : "text-muted")} aria-hidden="true" />
                  {item.label}
                </Link>
              </li>
            );
          })}
        </ul>

        <p className="mt-7 px-3 font-mono text-[10px] tracking-[0.2em] text-muted-2 uppercase">Explore</p>
        <ul className="mt-2 space-y-0.5">
          {EXPLORE_NAV.map((item) => {
            const active = isActive(pathname, item.href);
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  onClick={onNavigate}
                  aria-current={active ? "page" : undefined}
                  className={cx(
                    "flex items-center gap-2.5 rounded-[2px] px-3 py-2 text-[13px] transition",
                    active
                      ? "bg-white/[0.07] font-medium text-ink"
                      : "text-ink-soft hover:bg-white/[0.05] hover:text-ink",
                  )}
                >
                  <item.icon className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
                  {item.label}
                </Link>
              </li>
            );
          })}
        </ul>

        <div className="mt-7 rounded-[2px] border border-line bg-white/[0.02] p-3.5">
          <p className="font-mono text-[10px] tracking-[0.2em] text-muted-2 uppercase">Free beta</p>
          <p className="mt-1.5 text-[12.5px] leading-[1.6] text-ink-soft">
            20 req/min per key, 2,000 requests per rolling 24 hours. Limits are published in the{" "}
            <Link
              href="/docs/rate-limits"
              onClick={onNavigate}
              className="font-medium text-accent-deep underline decoration-accent/30 underline-offset-2 hover:decoration-accent"
            >
              docs
            </Link>
            .
          </p>
        </div>
      </nav>

      <div className="shrink-0 border-t border-line p-3">
        <div className="flex items-center gap-2.5 rounded-[2px] bg-white/[0.03] px-2.5 py-2">
          <span
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[2px] bg-ink font-mono text-[12px] font-semibold text-paper"
            aria-hidden="true"
          >
            {initial}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[13px] font-medium text-ink">{user.name}</span>
            <span className="block truncate text-[11px] text-muted">{user.email}</span>
          </span>
          <button
            type="button"
            onClick={onLogout}
            disabled={loggingOut}
            title="Sign out"
            aria-label="Sign out"
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-[2px] text-muted transition hover:bg-white/[0.06] hover:text-ink disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loggingOut ? (
              <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <LogOut className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

export function DashboardShell({ user, children }: { user: AuthUser; children: React.ReactNode }) {
  const pathname = usePathname() || "/dashboard";
  const router = useRouter();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    if (!drawerOpen) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setDrawerOpen(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drawerOpen]);

  async function logout() {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch {
      /* Clear client state anyway; the cookie may already be gone. */
    }
    router.replace("/");
    router.refresh();
  }

  return (
    <div className="flex min-h-screen w-full flex-1 bg-paper">
      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-screen w-[252px] shrink-0 border-r border-line bg-panel/80 backdrop-blur lg:block">
        <SidebarContent pathname={pathname} user={user} loggingOut={loggingOut} onLogout={logout} />
      </aside>

      {/* Mobile drawer */}
      {drawerOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Dashboard menu">
          <button
            type="button"
            aria-label="Close menu"
            onClick={() => setDrawerOpen(false)}
            className="absolute inset-0 cursor-default bg-black/70 backdrop-blur-[2px]"
          />
          <div className="absolute inset-y-0 left-0 w-[276px] max-w-[86vw] animate-fade-in border-r border-white/10 bg-panel shadow-[var(--shadow-float)]">
            <button
              type="button"
              aria-label="Close menu"
              onClick={() => setDrawerOpen(false)}
              className="absolute top-4 right-3 z-10 flex h-8 w-8 cursor-pointer items-center justify-center rounded-[2px] text-muted transition hover:bg-white/[0.06] hover:text-ink"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
            <SidebarContent
              pathname={pathname}
              user={user}
              loggingOut={loggingOut}
              onLogout={logout}
              onNavigate={() => setDrawerOpen(false)}
            />
          </div>
        </div>
      ) : null}

      {/* Content column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-line bg-paper/90 px-4 backdrop-blur-xl lg:hidden">
          <Logo showPlatform={false} />
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={openCommandPalette}
              aria-label="Search docs and pages"
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-[2px] text-white/70 transition hover:bg-white/10 hover:text-white"
            >
              <span className="kbd">⌘K</span>
            </button>
            <Link
              href="/playground"
              className="inline-flex h-9 items-center gap-1.5 rounded-[2px] border border-line-2 bg-white/[0.03] px-3 font-mono text-[10.5px] tracking-[0.1em] text-ink-soft uppercase"
            >
              <FlaskConical className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
              Playground
            </Link>
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open dashboard menu"
              aria-expanded={drawerOpen}
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-[2px] text-ink transition hover:bg-white/[0.06]"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1120px] flex-1 px-4 py-7 sm:px-7 lg:px-10 lg:py-9">{children}</main>

        <footer className="mx-auto flex w-full max-w-[1120px] flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 pb-7 font-mono text-[10.5px] tracking-[0.06em] text-muted-2 uppercase sm:px-7 lg:px-10">
          <span>QrioSera Platform · free beta</span>
          <span className="flex items-center gap-4">
            <Link href="/status" className="transition hover:text-ink">
              Mission control
            </Link>
            <Link href="/docs" className="transition hover:text-ink">
              Docs
            </Link>
            <a href="/health" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 transition hover:text-ink">
              Platform health
              <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
            </a>
          </span>
        </footer>
      </div>
    </div>
  );
}
