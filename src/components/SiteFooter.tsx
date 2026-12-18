// Shared footer with product, developer and model links; exports GitHubIcon.

import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { Logo } from "./Logo";
import { StatusPill } from "./StatusPill";
import { MODEL, SITE } from "@/lib/model-info";

export function GitHubIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.11.79-.25.79-.56 0-.27-.01-1.17-.02-2.12-3.2.7-3.88-1.36-3.88-1.36-.52-1.33-1.28-1.68-1.28-1.68-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.55-.29-5.24-1.28-5.24-5.69 0-1.26.45-2.29 1.19-3.1-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.77 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.84 1.19 3.1 0 4.42-2.69 5.39-5.26 5.68.41.36.78 1.06.78 2.14 0 1.55-.01 2.79-.01 3.17 0 .31.21.68.8.56A11.51 11.51 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z" />
    </svg>
  );
}

const COLUMNS: Array<{ heading: string; links: Array<{ label: string; href: string; external?: boolean }> }> = [
  {
    heading: "Platform",
    links: [
      { label: "Playground", href: "/playground" },
      { label: "Model & training", href: "/model" },
      { label: "Showcase", href: "/showcase" },
      { label: "Mission Control", href: "/status" },
      { label: "Changelog", href: "/changelog" },
      { label: "Pricing", href: "/#pricing" },
    ],
  },
  {
    heading: "Developers",
    links: [
      { label: "Documentation", href: "/docs" },
      { label: "Quickstart", href: "/docs#quickstart" },
      { label: "API reference", href: "/docs/generations" },
      { label: "OpenAPI spec", href: "/v1/openapi.json", external: true },
      { label: "Examples", href: "/docs/examples" },
      { label: "Rate limits", href: "/docs/rate-limits" },
    ],
  },
  {
    heading: "Model",
    links: [
      { label: "QrioSera-1 model card", href: "/docs/models" },
      { label: "Training repository", href: MODEL.repoUrl, external: true },
      { label: "Platform source", href: SITE.platformRepoUrl, external: true },
      { label: "Weights on Hugging Face", href: MODEL.weightsUrl, external: true },
      { label: "TinyStories dataset", href: MODEL.datasetUrl, external: true },
    ],
  },
];

export function SiteFooter() {
  const year = new Date().getFullYear();
  return (
    <footer className="relative mt-auto overflow-hidden border-t border-white/10 bg-paper">
      <div className="wrap relative py-14 sm:py-16">
        <div className="grid gap-10 md:grid-cols-[1.5fr_1fr_1fr_1.1fr]">
          <div>
            <Logo />
            <p className="mt-5 max-w-xs text-sm leading-relaxed text-muted">
              The developer platform for QrioSera-1 — a small language model trained from scratch, with API keys,
              usage logs, a playground and honest limits.
            </p>
            <div className="mt-5">
              <StatusPill showLatency />
            </div>
          </div>

          {COLUMNS.map((col) => (
            <div key={col.heading}>
              <h3 className="font-mono text-[10px] tracking-[0.24em] text-white/40 uppercase">{col.heading}</h3>
              <ul className="mt-4 space-y-2.5">
                {col.links.map((link) => (
                  <li key={link.label}>
                    {link.external ? (
                      <a
                        href={link.href}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="inline-flex items-center gap-1 text-[13.5px] text-white/60 transition hover:text-white"
                      >
                        {link.label}
                        <ArrowUpRight className="h-3 w-3 opacity-60" />
                      </a>
                    ) : (
                      <Link href={link.href} className="text-[13.5px] text-white/60 transition hover:text-white">
                        {link.label}
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="mt-12 flex flex-col gap-3 border-t border-white/10 pt-6 text-[11px] tracking-[0.04em] text-white/40 sm:flex-row sm:items-center sm:justify-between">
          <p>© {year} QrioSera. QrioSera-1 weights are released under Apache-2.0.</p>
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>Built by</span>
            <a
              href={SITE.portfolioUrl}
              target="_blank"
              rel="noreferrer noopener"
              className="inline-flex items-center gap-1 text-white/75 transition hover:text-white"
            >
              Naved Korabu
              <ArrowUpRight className="h-3 w-3" />
            </a>
            <span className="text-white/20">/</span>
            <a
              href={SITE.githubUrl}
              target="_blank"
              rel="noreferrer noopener"
              className="inline-flex items-center gap-1.5 text-white/75 transition hover:text-white"
            >
              <GitHubIcon className="h-3.5 w-3.5" />
              GitHub
            </a>
          </p>
        </div>
      </div>
    </footer>
  );
}
