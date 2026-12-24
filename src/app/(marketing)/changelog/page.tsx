// Public changelog: plain-language record of what shipped on QrioSera Platform.

import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, ArrowUpRight, GitBranch, Tag } from "lucide-react";
import { getRecentCommits, PLATFORM_REPO, repoUrl, TRAINING_REPO, type RepoCommit, type RepoRef } from "@/lib/github";
import { formatRelativeTime } from "@/lib/format";

export const metadata: Metadata = {
  title: "Changelog",
  description:
    "What shipped on QrioSera Platform, release by release: TOTP two-factor authentication, active sessions, showcase reporting and moderation hooks, a static Content-Security-Policy, the edge proxy, schema v2/v3 migrations and atomic rate limits, host operations, backups, monitoring and the deploy workflow, the DuckDNS deployment and OpenAPI spec, the Mission Control redesign, Showcase publishing, key rotation, account settings, CSV export and command-palette search.",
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
    version: "0.5.0",
    date: "2026-12-24",
    name: "Flight deck safety",
    summary:
      "Optional TOTP two-factor authentication with one-time recovery codes, an active-session list with remote sign-out, showcase reporting and operator moderation hooks, schema v3 and a static Content-Security-Policy at the proxy and Caddy.",
    tags: ["Security", "Accounts", "Moderation", "Database"],
    groups: [
      {
        heading: "Two-factor authentication",
        items: [
          "Optional TOTP (RFC 6238, SHA-1, 6 digits, 30-second steps, ±1 step window) for any authenticator app. Settings starts enrollment with your password, shows a QR code and manual key, confirms a live code and reveals ten one-time recovery codes (XXXX-XXXX-XXXX) shown only once.",
          "TOTP secrets are encrypted at rest with AES-256-GCM keyed by TOTP_ENCRYPTION_KEY; a time step can be claimed only once (users.totp_last_step replay guard), and recovery codes are stored as SHA-256 hashes and consumed atomically.",
          "POST /api/auth/login verifies the password first: 2FA-enabled accounts get 200 { two_factor_required: true } with no cookie, then sign in with a TOTP or recovery code. Wrong codes return 401 invalid_verification_code and share a 5-per-15-minute per-account budget (429 too_many_attempts).",
          "New /api/account/2fa routes: setup, confirm, disable and recovery-codes, each re-verifying the current password through the existing wrong-password budget.",
        ],
      },
      {
        heading: "Active sessions",
        items: [
          "Sessions now carry a public session_id (ses_ + 24 hex, unique and backfilled for existing rows) and a sanitized user_agent label (control characters stripped, at most 200 characters) recorded on login and signup.",
          "GET /api/account/sessions lists unexpired sessions with the current one flagged; DELETE /api/account/sessions/:id revokes one (clearing the cookie when it is the current session); POST /api/account/sessions/revoke-others signs out every other session. Settings shows the list with per-session and bulk sign-out.",
        ],
      },
      {
        heading: "Showcase moderation",
        items: [
          "Visitors can report a community story from the gallery (POST /api/showcase/:id/report, reason 1–300 characters, optional session, 10 reports per hour per IP, de-duplicated per reporter while open, official examples cannot be reported).",
          "An operator holding MODERATION_TOKEN can POST /api/showcase/:id/moderate with the x-moderation-token header and action hide, unhide or dismiss_reports; open reports resolve as hidden or dismissed. Hidden stories leave public listings while their owner still sees them flagged, and official stories stay public.",
        ],
      },
      {
        heading: "Content-Security-Policy and schema v3",
        items: [
          "src/lib/security-headers.ts defines one static CSP shared by src/proxy.ts and mirrored verbatim in deploy/Caddyfile: default-src 'self', base-uri 'self', form-action 'self', frame-ancestors 'none', object-src 'none', script-src 'self' 'unsafe-inline', style-src 'self' 'unsafe-inline', img-src 'self' data: blob:, font-src 'self', connect-src 'self', manifest-src 'self', media-src 'self', worker-src 'self' blob:. Development adds 'unsafe-eval' and websocket sources; a test asserts Caddyfile parity.",
          "Schema v3 (two_factor_sessions_moderation): TOTP columns on users, user_recovery_codes and showcase_reports tables, session_id/user_agent on sessions, hidden_at/hidden_reason on showcase and supporting indexes. Existing v2 databases upgrade in one transaction with session ids backfilled; v1 databases migrate straight to v3 and failed migrations roll back.",
          "Optional TOTP_ENCRYPTION_KEY and MODERATION_TOKEN documented in deploy/.env.example and the deployment docs.",
        ],
      },
    ],
  },
  {
    version: "0.4.0",
    date: "2026-12-24",
    name: "Flight rules",
    summary:
      "Production hardening: an edge proxy with request ids, security headers and JSON API guards; a versioned schema v2 with a transactional migration; atomic sliding-window rate limits and credential abuse budgets; and lazy maintenance cleanup.",
    tags: ["Security", "Database", "Rate limits", "Edge"],
    groups: [
      {
        heading: "Edge proxy",
        items: [
          "src/proxy.ts runs on every page and API request except Next assets: it mints a server-generated req_<24 hex> x-request-id, forwards it to handlers, adds baseline security headers (plus HSTS over HTTPS) and applies one shared route policy table.",
          "Unknown /api/* and /v1/* paths return JSON 404 not_found; unsupported methods return JSON 405 method_not_allowed with an Allow header (HEAD allowed wherever GET is); CORS preflight for /v1/* and /api/repo is answered centrally with 204.",
          "Body framing at the edge: chunked bodies are 411 length_required, malformed lengths are 400 invalid_content_length, per-route caps return 413 payload_too_large (8 KB account/keys, 16 KB showcase, 32 KB auth/generations/playground/demo, 64 KB tokenize) and non-empty bodies without a JSON Content-Type return 415 unsupported_media_type.",
        ],
      },
      {
        heading: "Database",
        items: [
          "Schema v2: schema_migrations, log_sources, a reserved official account that owns the seeded showcase rows and cannot sign in or be deleted, real foreign keys with cascade and set-null actions, CHECK constraints, typed showcase sampling columns replacing params_json, and key name/prefix snapshots on request_logs.",
          "Existing v1 databases migrate once in a transaction: rows are repaired and copied, orphaned or blank showcase rows are skipped, legacy tables are dropped, PRAGMA foreign_key_check must pass and any failure rolls back leaving v1 untouched.",
          "WAL journal mode, busy_timeout = 5000 and PRAGMA foreign_keys = ON on every connection.",
        ],
      },
      {
        heading: "Rate limits and auth",
        items: [
          "Rate limiting moved from log counting to atomic sliding-window reservations in rate_limit_events, so concurrent requests cannot overshoot and rejected requests never extend their window; multi-bucket admission rolls back earlier slots when a later bucket is full.",
          "New separate tokenize budget of 120 requests per minute per API key; the x-ratelimit-remaining-requests header now reports remaining slots without the old off-by-one subtraction.",
          "Credential abuse budgets: failed sign-ins per IP (30 / 15 min) and per email (10 / 15 min), sign-ups per IP (5 / hour) and wrong current passwords per account (5 / 15 min), keyed by salted scoped hashes.",
          "Key creation enforces the 10-active-key cap atomically; rotation is compare-and-swap and returns 409 key_conflict on a concurrent change; account deletion removes rate-limit buckets and cascades through every owned table in one batch.",
          "Lazy maintenance every five minutes deletes expired rate-limit events, expired sessions and request logs older than 180 days.",
        ],
      },
    ],
  },
  {
    version: "0.3.3",
    date: "2026-12-23",
    name: "Ground support",
    summary:
      "The passing Dependabot updates adopted into main, GitHub Actions on checkout/setup-node v7 and an Uptime run on every push that touches the probe.",
    tags: ["Dependencies", "CI"],
    groups: [
      {
        heading: "Changed",
        items: [
          "tailwindcss and @tailwindcss/turbopack bumped from 4.3.3 to 4.3.5, and @types/node from ^20 to ^26 (26.6.12) from Dependabot PRs #3 and #5.",
          "actions/checkout and actions/setup-node bumped from v4 to v7 across the CI, Deploy and Uptime workflows (Dependabot PR #2).",
          "The Uptime workflow now also runs on pushes to main that change .github/workflows/uptime.yml or scripts/smoke.mjs, so probe edits are verified immediately; the hourly schedule stays at :17.",
        ],
      },
      {
        heading: "Deferred",
        items: [
          "Dependabot PR #4 (TypeScript 7.1.2) fails the CI typecheck and PR #1 (node:26-bookworm-slim Docker base) is a runtime major; both stay open for a deliberate upgrade.",
        ],
      },
    ],
  },
  {
    version: "0.3.2",
    date: "2026-12-23",
    name: "Clear signal",
    summary:
      "Accessibility fixes across every public page, a branded 404, a step-by-step training guide, security headers at the edge, version-tagged deploys and public-repository README badges.",
    tags: ["Accessibility", "Docs", "Security", "Deploy"],
    groups: [
      {
        heading: "New",
        items: [
          "Training guide at /docs/training: install the public MoghalPathan/QrioSera repository, prepare TinyStories, train the 29.4M model, generate from the CLI, serve the FastAPI API, use the Hugging Face weights or point QrioSera Platform at a local server with QRIOSERA_UPSTREAM_URL. Linked from the docs sidebar, command palette, docs index, model card and /model.",
          "Branded 404 page (src/app/not-found.tsx) with header, main landmark, footer and links home, to the docs and to Mission Control.",
          "Version-tagged deploys: deploy.ps1 and the manual Deploy workflow pass the package.json version to deploy/remote.sh, which tags each new image as qriosera-platform:v<version> next to :latest and :previous. The runbook covers listing, rolling back to and pruning version tags.",
          "README badges for CI, Uptime, Deploy, Apache-2.0 and the live site, plus links to the public platform and training repositories.",
        ],
      },
      {
        heading: "Accessibility and security",
        items: [
          "Contrast: muted-2 lightened from #5c616c to #7a808c and low-opacity white labels raised on the landing page, showcase, model, status, docs, auth and footer so small text meets WCAG AA.",
          "Keyboard access: scrollable code blocks, the Mission Control JSON panel and the dashboard request log are focusable with accessible labels.",
          "Structure: footer column headings changed from h3 to h2, and the new not-found page supplies the missing main landmark and regions.",
          "Caddy now sets HSTS, X-Content-Type-Options, X-Frame-Options, Referrer-Policy, Permissions-Policy and Cross-Origin-Opener-Policy on every route and removes the Server header.",
        ],
      },
      {
        heading: "Docs",
        items: [
          "README and docs/features.md updated for nine documentation pages and 24 command-palette destinations; sitemap and docs next links include the training guide.",
        ],
      },
    ],
  },
  {
    version: "0.3.1",
    date: "2026-12-23",
    name: "Flight operations",
    summary:
      "The host now takes care of itself: daily verified SQLite backups, a two-minute local and public health watchdog with optional alerts, SSH/firewall hardening and swap, a manual GitHub Actions deploy workflow and six official Showcase examples.",
    tags: ["Operations", "Backups", "Monitoring", "CI/CD", "Showcase"],
    groups: [
      {
        heading: "Operations",
        items: [
          "deploy/host/provision.sh: idempotent host setup adding 1 GB swap, sqlite3/fail2ban/ufw, the backup and watchdog units, an sshd hardening drop-in (no root or password login, MaxAuthTries 3, X11 off, idle timeout), a systemd-backed fail2ban jail for sshd and UFW allowing only 22/80/443.",
          "Daily backups via qriosera-backup.timer: SQLite online .backup, PRAGMA integrity_check, gzip and 14-day retention under /opt/qriosera-platform/backups; restore steps are in deploy/README.md.",
          "Two-minute health watchdog via qriosera-health.timer: probes the platform and model on loopback and over public HTTPS, logs state transitions to the journal and can post to ALERT_WEBHOOK_URL or ping a dead-man's-switch PING_URL from /opt/qriosera-platform/monitor.env.",
          "Platform container logs are capped at three 10 MB files via the json-file driver.",
        ],
      },
      {
        heading: "Deploy and monitoring",
        items: [
          "Manual Deploy workflow (.github/workflows/deploy.yml): runs tests, builds the linux/amd64 image on GitHub's runner, ships it with deploy/remote.sh (shared with deploy.ps1), restarts the platform and retries npm run smoke until production answers.",
          "npm run smoke (scripts/smoke.mjs): nine production checks across both health endpoints, /api/status, /v1/openapi.json, /model, /docs, sitemap.xml, robots.txt and the PNG share card; the hourly Uptime workflow runs the same probe without touching the host.",
          "deploy/remote.sh extracted from deploy.ps1 so local and CI deploys share rollback tagging, env handling and compose restart.",
        ],
      },
      {
        heading: "Showcase and repository",
        items: [
          "Official Showcase examples: six starter stories with user_id = official and author QrioSera, marked Official example on /showcase and the landing featured strip and protected from owner deletes. npm run seed:showcase generates them through the live model as idempotent SQL.",
          "Repository housekeeping: .gitattributes (LF for scripts/docs, CRLF for PowerShell, binary guards), .editorconfig, .nvmrc, weekly Dependabot updates, a feature-request issue form, private vulnerability reporting link and an updated PR template and CONTRIBUTING guide.",
          "Docs: new deploy runbook covering host layout, provisioning, backups/restore, watchdog, SSH/firewall, DuckDNS, rollback and the optional GITHUB_TOKEN, plus updated deployment, observability and roadmap pages.",
        ],
      },
      {
        heading: "Fixed",
        items: [
          "Added src/app/favicon.ico (16, 32 and 48 px) matching the SVG mark so direct browser requests to /favicon.ico, such as on /v1/openapi.json, return an icon instead of a 404.",
        ],
      },
    ],
  },
  {
    version: "0.3.0",
    date: "2026-12-23",
    name: "Production flight",
    summary:
      "The platform now runs at qriosera.duckdns.org next to the model server, reads the training repository live, publishes an OpenAPI spec and ships with an automated test suite.",
    tags: ["DuckDNS", "OpenAPI", "GitHub", "Tests", "SEO"],
    groups: [
      {
        heading: "New",
        items: [
          "Production deployment at qriosera.duckdns.org: Caddy routes /generate and /health to the QrioSera-1 FastAPI server and everything else to the platform container, so the existing model API keeps its contract.",
          "GET /v1/openapi.json: OpenAPI 3.1 description of /v1/generations, /v1/tokenize and /v1/models, generated from the same constants the routes validate against and the package version.",
          "Model page at /model and GET /api/repo: cached snapshot of the MoghalPathan/QrioSera training repository (overview, recent commits, root tree) with a clear live: false fallback when GitHub is unreachable or rate-limited.",
          "Repository activity panels on /changelog for both the training repo and this platform repo.",
          "Automated test suite (npm test, Node test runner + tsx) covering gateway validation and upstream error mapping, key lifecycle and rotation, rate limits, usage aggregation, GitHub fallbacks, the OpenAPI builder and route handlers; CI now runs it before the build.",
          "sitemap.xml, robots.txt and a generated Open Graph image for link previews.",
        ],
      },
      {
        heading: "Changed",
        items: [
          "The platform liveness probe is GET /api/health; GET /health on the public hostname belongs to the model server and reports its status and parameter count. The in-app docs and sidebar now say so and link the OpenAPI spec.",
          "Docker builds opt into Next.js standalone output via NEXT_OUTPUT=standalone, so local and CI builds keep the standard server that next start expects.",
          "deploy.ps1 tags the current image as qriosera-platform:previous on the host before loading a new one, making rollback a one-command operation.",
          "README and deployment docs describe the DuckDNS host as the supported target instead of the untested Vercel setup.",
        ],
      },
    ],
  },
  {
    version: "0.2.0",
    date: "2026-12-16",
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
    date: "2026-12-14",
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

function RepoActivity({ title, repo, commits }: { title: string; repo: RepoRef; commits: RepoCommit[] }) {
  return (
    <div className="rounded-[2px] border border-white/10 bg-panel">
      <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
        <div className="min-w-0">
          <p className="font-mono text-[9.5px] tracking-[0.22em] text-muted-2 uppercase">{title}</p>
          <p className="mt-1 truncate font-mono text-[12.5px] text-ink">
            {repo.owner}/{repo.name}
          </p>
        </div>
        <a
          href={repoUrl(repo)}
          target="_blank"
          rel="noreferrer noopener"
          aria-label={`Open ${repo.name} on GitHub`}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[2px] border border-line-2 text-muted transition hover:border-white/30 hover:text-ink"
        >
          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
        </a>
      </div>
      {commits.length > 0 ? (
        <ul className="divide-y divide-line">
          {commits.map((commit) => (
            <li key={commit.sha}>
              <a
                href={commit.url}
                target="_blank"
                rel="noreferrer noopener"
                className="flex items-start gap-3 px-5 py-3 transition hover:bg-white/[0.02]"
              >
                <GitBranch className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-2" aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] text-ink-soft">{commit.title}</span>
                  <span className="mt-0.5 block font-mono text-[10px] text-muted-2">
                    {commit.shortSha} · {formatRelativeTime(new Date(commit.date).getTime())}
                  </span>
                </span>
              </a>
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-5 py-6 text-[13px] leading-relaxed text-muted">
          GitHub is unavailable right now, so this panel stays empty instead of showing stale commits.
        </p>
      )}
    </div>
  );
}

export default async function ChangelogPage() {
  const [trainingCommits, platformCommits] = await Promise.all([
    getRecentCommits(TRAINING_REPO, 5),
    getRecentCommits(PLATFORM_REPO, 5),
  ]);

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

        <section className="mx-auto mt-16 max-w-4xl">
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-4">
            <div>
              <p className="eyebrow">Repository activity</p>
              <h2 className="mt-3 font-serif text-[clamp(1.9rem,4vw,2.8rem)] leading-[0.94] text-ink uppercase">
                Read the commits
              </h2>
            </div>
            <p className="max-w-xs text-[12.5px] leading-relaxed text-muted">
              Fetched from GitHub and cached for 30 minutes. Training happens in QrioSera; this platform lives in host.
            </p>
          </div>
          <div className="mt-6 grid gap-6 md:grid-cols-2">
            <RepoActivity title="QrioSera · training" repo={TRAINING_REPO} commits={trainingCommits} />
            <RepoActivity title="host · platform" repo={PLATFORM_REPO} commits={platformCommits} />
          </div>
        </section>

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
