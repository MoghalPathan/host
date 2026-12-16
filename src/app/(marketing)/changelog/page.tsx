// Public changelog: plain-language record of what shipped on QrioSera Platform.

import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Tag } from "lucide-react";

export const metadata: Metadata = {
  title: "Changelog",
  description:
    "What shipped on QrioSera Platform, release by release: the Mission Control redesign, Showcase publishing, key rotation, account settings, CSV export and command-palette search.",
};

interface Release {
  version: string;
  date: string;
  name: string;
  summary: string;
  tags: string[];
  groups: Array<{ heading: string; items: string[] }>;
}

const RELEASES: Release[] = [
  {
    version: "0.2.0",
    date: "2026-12-22",
    name: "Mission Control",
    summary:
      "A full SpaceX-inspired redesign and a set of features that close the loop between generating a story, sharing it and operating an account.",
    tags: ["Design", "Showcase", "Rotate keys", "Settings", "CSV export"],
    groups: [
      {
        heading: "New",
        items: [
          "Mission Control at /status: live platform and upstream checks, aggregate usage telemetry (counts only, 429s excluded) and published limits. /api/status now includes the aggregate stats object alongside its existing fields.",
          "Showcase at /showcase: opt-in publishing of successful playground runs with title, prompt, continuation, sampling settings and token counts. Authors can remove their own stories at any time (POST /api/showcase, DELETE /api/showcase/:id).",
          "Key rotation: POST /api/keys/:id/rotate issues a new 192-bit secret for the same key id. The old secret stops authenticating immediately and the new secret is shown once.",
          "Account settings at /dashboard/settings: change display name, change password (which signs out every other session) or delete the account and its keys, logs and showcase stories with password confirmation (PATCH /api/account, DELETE /api/account).",
          "Usage CSV export: GET /api/usage/export?days=7|14|30|90 downloads up to 5,000 request-log rows for the signed-in account, with the same 429 exclusion as the usage page.",
          "Command palette (⌘K / Ctrl+K) and docs sidebar search covering documentation, platform pages and console screens.",
        ],
      },
      {
        heading: "Changed",
        items: [
          "New brand system: a custom QRIOSERA wordmark and emblem, a matching favicon, and a dark flight-deck interface with full-bleed hero visuals, numbered sections and monochrome square controls.",
          "Typography switched to a self-hosted DIN-inspired stack — Barlow for UI, Barlow Condensed for display headlines and JetBrains Mono for code and telemetry. No build-time font fetch.",
          "Landing page rebuilt around the new design and updated with the new features. Playground output can now be published to the Showcase directly from the result panel.",
          "Docs prose, code blocks, tables and the dashboard shell restyled for the dark theme.",
        ],
      },
      {
        heading: "Unchanged",
        items: [
          "All /v1 API contracts: POST /v1/generations, POST /v1/tokenize, GET /v1/models, error envelope, rate-limit headers and 429 codes.",
          "Limits: 20 requests per minute per key, 2,000 per rolling day per account, 6 demo tries per 5 minutes per IP; 429 responses stay out of usage and rate-limit windows.",
          "Security model: API keys stored only as SHA-256 hashes and shown once; public demo prompts never stored; upstream URL never exposed to clients.",
        ],
      },
    ],
  },
  {
    version: "0.1.0",
    date: "2026-12-22",
    name: "First flight",
    summary: "First complete beta of the QrioSera Platform: the developer API, console and documentation.",
    tags: ["Beta", "API", "Console"],
    groups: [
      {
        heading: "Added",
        items: [
          "Landing page with a real, per-IP rate-limited live demo.",
          "Eight documentation pages driven by the same limits as the API.",
          "Email/password accounts with scrypt hashing and opaque sessions.",
          "API key creation with one-time reveal, revoke and delete.",
          "Dashboard overview, usage charts, per-key breakdown and request log.",
          "Playground with presets, sampling controls, key attribution and history.",
          "POST /v1/generations, POST /v1/tokenize, GET /v1/models, /health and /api/status.",
          "TypeScript byte-level BPE tokenizer verified against Python vectors.",
        ],
      },
    ],
  },
];

export default function ChangelogPage() {
  return (
    <div className="relative overflow-hidden">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[380px] bg-[radial-gradient(ellipse_60%_70%_at_25%_0%,rgba(90,130,220,0.12),transparent_70%)]" aria-hidden="true" />
      <div className="wrap relative py-14 sm:py-20">
        <header className="mb-12 border-b border-white/10 pb-8">
          <p className="eyebrow">Changelog</p>
          <h1 className="mt-4 font-serif text-[clamp(2.8rem,7vw,5.4rem)] leading-[0.86] tracking-[0.005em] text-ink">
            Every change,
            <br />
            in plain language.
          </h1>
          <p className="mt-5 max-w-2xl text-[16px] leading-[1.75] text-ink-soft">
            What shipped on QrioSera Platform and when. Features are listed only once they are live — no roadmap items
            dressed up as releases.
          </p>
        </header>

        <div className="mx-auto max-w-4xl space-y-14">
          {RELEASES.map((release) => (
            <article key={release.version} className="grid gap-6 md:grid-cols-[170px_1fr] md:gap-10">
              <div className="md:sticky md:top-24 md:self-start">
                <p className="font-display text-[44px] leading-none font-semibold tracking-[0.01em] text-ink tabular-nums">
                  v{release.version}
                </p>
                <p className="mt-2 font-mono text-[10.5px] tracking-[0.16em] text-muted uppercase">{release.date}</p>
                <p className="mt-1 font-mono text-[10.5px] tracking-[0.16em] text-white/70 uppercase">{release.name}</p>
                <div className="mt-4 flex flex-wrap gap-1.5">
                  {release.tags.map((tag) => (
                    <span
                      key={tag}
                      className="rounded-[2px] border border-line-2 bg-white/[0.02] px-2 py-0.5 font-mono text-[10px] text-muted"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              </div>

              <div className="min-w-0 rounded-[2px] border border-white/10 bg-panel p-6 sm:p-8">
                <p className="flex items-start gap-2.5 text-[15px] leading-[1.7] text-ink">{release.summary}</p>

                {release.groups.map((group) => (
                  <div key={group.heading} className="mt-7 border-t border-line pt-5">
                    <h2 className="flex items-center gap-2 font-mono text-[10.5px] tracking-[0.22em] text-muted uppercase">
                      <Tag className="h-3 w-3" aria-hidden="true" />
                      {group.heading}
                    </h2>
                    <ul className="mt-4 space-y-3 text-[14px] leading-[1.72] text-ink-soft">
                      {group.items.map((item) => (
                        <li key={item} className="flex gap-3">
                          <span className="mt-[10px] h-1 w-1.5 shrink-0 bg-white/35" aria-hidden="true" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </article>
          ))}
        </div>

        <div className="mx-auto mt-14 flex max-w-4xl flex-wrap items-center justify-between gap-4 border-t border-white/10 pt-8">
          <p className="text-[13.5px] leading-relaxed text-muted">
            Source, issues and pull requests live in the{" "}
            <a
              href="https://github.com/MoghalPathan/host"
              target="_blank"
              rel="noreferrer noopener"
              className="font-medium text-white underline decoration-white/30 underline-offset-4 hover:decoration-white"
            >
              GitHub repository
            </a>
            . API contract details are in the{" "}
            <Link href="/docs" className="font-medium text-white underline decoration-white/30 underline-offset-4 hover:decoration-white">
              docs
            </Link>
            .
          </p>
          <Link href="/status" className="btn btn-outline h-10 px-4">
            Open Mission Control
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </div>
  );
}
