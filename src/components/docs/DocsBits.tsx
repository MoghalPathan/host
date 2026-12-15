// Small docs building blocks: page heads, callouts, endpoint badges and tables.

import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, CircleCheck, Info, TriangleAlert } from "lucide-react";
import { cx } from "@/lib/format";

export function PageHead({
  eyebrow = "Documentation",
  title,
  lead,
}: {
  eyebrow?: string;
  title: string;
  lead: ReactNode;
}) {
  return (
    <header className="mb-10 border-b border-line pb-8">
      <p className="eyebrow">{eyebrow}</p>
      <h1 className="mt-3 font-display text-[44px] leading-[0.95] font-semibold tracking-[0.01em] text-ink uppercase sm:text-[54px]">
        {title}
      </h1>
      <p className="mt-5 max-w-2xl text-[16.5px] leading-[1.72] text-ink-soft">{lead}</p>
    </header>
  );
}

export function EndpointBadge({ method, path }: { method: "GET" | "POST"; path: string }) {
  return (
    <div className="my-5 inline-flex flex-wrap items-center gap-3 rounded-[2px] border border-line-2 bg-panel px-3.5 py-2.5">
      <span
        className={cx(
          "rounded-[2px] px-2 py-1 font-mono text-[10.5px] font-semibold tracking-[0.14em] uppercase",
          method === "POST" ? "bg-accent-soft text-accent-deep" : "bg-good-soft text-good",
        )}
      >
        {method}
      </span>
      <span className="font-mono text-[14px] text-ink">{path}</span>
    </div>
  );
}

export function Callout({
  tone = "info",
  title,
  children,
}: {
  tone?: "info" | "warn" | "good";
  title?: string;
  children: ReactNode;
}) {
  const styles = {
    info: "border-accent/25 bg-accent-soft/50 text-accent-deep",
    warn: "border-warn/25 bg-warn-soft text-warn",
    good: "border-good/25 bg-good-soft text-good",
  }[tone];
  const Icon = tone === "warn" ? TriangleAlert : tone === "good" ? CircleCheck : Info;
  return (
    <div className={cx("my-6 flex gap-3 rounded-[2px] border px-4 py-3.5 text-[14px] leading-[1.68]", styles)}>
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0">
        {title ? <div className="mb-0.5 font-semibold tracking-[0.02em] uppercase">{title}</div> : null}
        <div className="[&_a]:font-medium [&_a]:underline [&_a]:underline-offset-2 [&_code]:rounded-[2px] [&_code]:border [&_code]:border-current/20 [&_code]:bg-black/30 [&_code]:px-1 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-[0.86em]">
          {children}
        </div>
      </div>
    </div>
  );
}

export function ParamTable({
  rows,
}: {
  rows: Array<{ name: string; type: string; default?: string; description: ReactNode }>;
}) {
  return (
    <div className="table-wrap scroll-thin">
      <table className="min-w-[660px]">
        <thead>
          <tr>
            <th>Parameter</th>
            <th>Type</th>
            <th>Default</th>
            <th>Description</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.name}>
              <td className="whitespace-nowrap">
                <code>{row.name}</code>
              </td>
              <td className="font-mono text-[12.5px] whitespace-nowrap text-muted">{row.type}</td>
              <td className="font-mono text-[12.5px] whitespace-nowrap text-muted">{row.default ?? "—"}</td>
              <td className="min-w-[280px]">{row.description}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function FieldTable({
  rows,
}: {
  rows: Array<{ name: string; type: string; description: ReactNode }>;
}) {
  return (
    <div className="table-wrap scroll-thin">
      <table className="min-w-[620px]">
        <thead>
          <tr>
            <th>Field</th>
            <th>Type</th>
            <th>Description</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.name}>
              <td className="whitespace-nowrap">
                <code>{row.name}</code>
              </td>
              <td className="font-mono text-[12.5px] whitespace-nowrap text-muted">{row.type}</td>
              <td className="min-w-[280px]">{row.description}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function NextLinks({
  links,
}: {
  links: Array<{ href: string; title: string; blurb: string }>;
}) {
  return (
    <div className="mt-14 border-t border-line pt-8">
      <p className="eyebrow">Next</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {links.map((link) => (
          <Link
            key={link.href}
            href={link.href}
            className="group block rounded-[2px] border border-line bg-panel p-5 text-ink no-underline transition hover:border-white/30 hover:bg-panel-2"
          >
            <span className="flex items-center justify-between gap-3 text-[12px] font-semibold tracking-[0.14em] text-ink uppercase">
              {link.title}
              <ArrowRight
                className="h-4 w-4 text-muted transition group-hover:translate-x-0.5 group-hover:text-white"
                aria-hidden="true"
              />
            </span>
            <span className="mt-2 block font-sans text-[13px] leading-relaxed text-muted normal-case">{link.blurb}</span>
          </Link>
        ))}
      </div>
    </div>
  );
}
