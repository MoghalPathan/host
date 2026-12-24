// Generates the official Showcase starter stories with the live QrioSera-1 model and prints
// idempotent SQLite statements. Stories are inserted with user_id = "official" and fixed
// ids (pub_official_*), so re-running only adds missing rows and never overwrites existing ones.
//
// Usage:
//   npx tsx scripts/seed-showcase.ts --out showcase-seed.sql
//   npx tsx scripts/seed-showcase.ts > showcase-seed.sql
//
// Options:
//   --out <file>            Write SQL to a file instead of stdout.
//   --base-time <value>     Newest story timestamp: ISO date or epoch milliseconds (default: now).
//   --upstream <url>        Inference server (default: QRIOSERA_UPSTREAM_URL or production).
//
// Apply the SQL to a local database with `sqlite3 .data/qriosera.db < showcase-seed.sql`; on the
// model host use `sudo sqlite3 /opt/qriosera-platform/data/qriosera.db < showcase-seed.sql`.

import fs from "node:fs";
import path from "node:path";
import { parseGenerationParams, type GenerationParams } from "../src/lib/gateway";
import { LIMITS, MODEL } from "../src/lib/model-info";
import { SHOWCASE_OFFICIAL_AUTHOR, SHOWCASE_OFFICIAL_USER_ID } from "../src/lib/showcase";
import { countTokens } from "../src/lib/tokenizer";

interface ShowcaseSeed {
  slug: string;
  title: string;
  prompt: string;
  params: { max_new_tokens: number; temperature: number; top_k: number };
  /** How many hours before --base-time this story was published. */
  ageHours: number;
}

export const SHOWCASE_SEEDS: ShowcaseSeed[] = [
  {
    slug: "pip-and-the-big-box",
    title: "Pip and the Big Box",
    prompt: "Once upon a time, a little robot named Pip",
    params: { max_new_tokens: 120, temperature: 0.75, top_k: 40 },
    ageHours: 7,
  },
  {
    slug: "mia-and-the-red-ball",
    title: "Mia and the Shiny Red Ball",
    prompt: "One day, a little girl named Mia found a shiny red ball in the garden.",
    params: { max_new_tokens: 120, temperature: 0.8, top_k: 40 },
    ageHours: 29,
  },
  {
    slug: "the-little-dragon",
    title: "The Little Dragon and the Dark",
    prompt: "The little dragon was afraid of the dark, so",
    params: { max_new_tokens: 120, temperature: 0.85, top_k: 50 },
    ageHours: 52,
  },
  {
    slug: "tim-and-the-shiny-key",
    title: "Tim and the Shiny Key",
    prompt: "A boy named Tim found a shiny key under the old tree.",
    params: { max_new_tokens: 120, temperature: 0.8, top_k: 40 },
    ageHours: 76,
  },
  {
    slug: "lily-max-and-the-park",
    title: "Lily, Max and the Park",
    prompt: "Lily and her dog Max went to the park on a sunny day.",
    params: { max_new_tokens: 120, temperature: 0.8, top_k: 40 },
    ageHours: 101,
  },
  {
    slug: "nova-and-the-stars",
    title: "Nova and the Stars",
    prompt: "One night, a small rocket named Nova looked up at the stars and",
    params: { max_new_tokens: 120, temperature: 0.8, top_k: 40 },
    ageHours: 127,
  },
];

interface CliOptions {
  out: string | null;
  baseTime: number;
  upstream: string;
}

function usage(): string {
  return [
    "Usage: npx tsx scripts/seed-showcase.ts [options]",
    "",
    "  --out <file>         Write SQL to a file instead of stdout",
    "  --base-time <value>  Newest story timestamp (ISO date or epoch ms; default: now)",
    "  --upstream <url>     Inference server (default: QRIOSERA_UPSTREAM_URL or production)",
    "  -h, --help           Show this help",
    "",
  ].join("\n");
}

function parseBaseTime(value: string): number {
  const numeric = Number(value);
  const ms = Number.isFinite(numeric) ? numeric : Date.parse(value);
  if (!Number.isFinite(ms) || ms < Date.UTC(2020, 0, 1)) {
    throw new Error(`Invalid --base-time "${value}": use an ISO date or epoch milliseconds.`);
  }
  return ms;
}

function parseArgs(argv: string[]): CliOptions {
  let out: string | null = null;
  let baseTime = Date.now();
  let upstream = (process.env.QRIOSERA_UPSTREAM_URL || MODEL.upstreamUrl).replace(/\/+$/, "");

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const value = (): string => {
      const next = argv[++i];
      if (!next) throw new Error(`${arg} needs a value.\n\n${usage()}`);
      return next;
    };
    if (arg === "--out") out = value();
    else if (arg === "--base-time") baseTime = parseBaseTime(value());
    else if (arg === "--upstream") upstream = value().replace(/\/+$/, "");
    else if (arg === "--help" || arg === "-h") {
      process.stdout.write(usage());
      process.exit(0);
    } else {
      throw new Error(`Unknown argument: ${arg}\n\n${usage()}`);
    }
  }

  return { out, baseTime, upstream };
}

async function generateContinuation(upstream: string, params: GenerationParams): Promise<string> {
  let res: Response | null = null;
  for (let attempt = 1; attempt <= 3 && res === null; attempt++) {
    try {
      res = await fetch(`${upstream}/generate`, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify(params),
        signal: AbortSignal.timeout(LIMITS.requestTimeoutMs),
      });
    } catch (err) {
      const name = (err as { name?: string } | null)?.name;
      const timedOut = name === "TimeoutError" || name === "AbortError";
      if (!timedOut && attempt < 3) {
        process.stderr.write(`network error, retrying (${attempt}/2) ... `);
        await new Promise((resolve) => setTimeout(resolve, 1500 * attempt));
        continue;
      }
      throw new Error(
        timedOut
          ? `model at ${upstream} did not respond within ${Math.round(LIMITS.requestTimeoutMs / 1000)}s`
          : `could not reach model at ${upstream}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }
  if (!res) throw new Error(`could not reach model at ${upstream}`);
  if (!res.ok) {
    const detail = (await res.text().catch(() => "")).slice(0, 300);
    throw new Error(`model at ${upstream} returned HTTP ${res.status}${detail ? `: ${detail}` : ""}`);
  }

  let data: unknown;
  try {
    data = await res.json();
  } catch {
    throw new Error("model returned an unreadable JSON response");
  }
  const body = (data ?? {}) as { text?: unknown; tokens?: unknown };
  if (typeof body.text !== "string" || typeof body.tokens !== "number" || !Number.isFinite(body.tokens)) {
    throw new Error("model returned an unexpected response shape (expected { text, tokens })");
  }

  const fullText = body.text.replace(/\r\n?/g, "\n");
  const prompt = params.prompt;
  const continuation = fullText.startsWith(prompt) ? fullText.slice(prompt.length) : fullText;
  if (continuation.trim().length === 0) throw new Error("model returned an empty continuation");
  if (Array.from(continuation).length > 4000) throw new Error("continuation is longer than the 4,000-character Showcase limit");
  return continuation;
}

function sqlString(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  const started = Date.now();
  const lines: string[] = [
    "-- Official QrioSera Showcase examples generated by scripts/seed-showcase.ts.",
    "-- Idempotent: fixed ids (pub_official_*) and INSERT OR IGNORE leave existing rows alone.",
    "-- Apply after the app has created schema v2: applySchema() seeds the reserved `official` owner.",
    "PRAGMA busy_timeout = 5000;",
    "BEGIN;",
  ];

  for (let index = 0; index < SHOWCASE_SEEDS.length; index++) {
    const seed = SHOWCASE_SEEDS[index];
    const params = parseGenerationParams({ prompt: seed.prompt, ...seed.params });
    const label = `[${index + 1}/${SHOWCASE_SEEDS.length}] ${seed.title}`;
    process.stderr.write(`${label} ... `);

    const continuation = await generateContinuation(options.upstream, params);
    const promptTokens = countTokens(params.prompt);
    const completionTokens = countTokens(continuation);
    const createdAt = Math.round(options.baseTime - seed.ageHours * 3_600_000);
    const id = `pub_official_${seed.slug}`;
    // Store only the sampling settings, matching what createShowcaseItem writes.
    const showcaseParams = {
      max_new_tokens: params.max_new_tokens,
      temperature: params.temperature,
      top_k: params.top_k,
    };

    lines.push(
      "",
      `-- ${seed.title}`,
      "INSERT OR IGNORE INTO showcase (id, user_id, author_name, title, prompt, continuation, max_new_tokens, temperature, top_k, prompt_tokens, completion_tokens, created_at) VALUES (",
      `  ${sqlString(id)}, ${sqlString(SHOWCASE_OFFICIAL_USER_ID)}, ${sqlString(SHOWCASE_OFFICIAL_AUTHOR)}, ${sqlString(seed.title)},`,
      `  ${sqlString(params.prompt)}, ${sqlString(continuation)},`,
      `  ${showcaseParams.max_new_tokens}, ${showcaseParams.temperature}, ${showcaseParams.top_k},`,
      `  ${promptTokens}, ${completionTokens}, ${createdAt}`,
      ");",
    );
    process.stderr.write(`ok (${completionTokens} completion tokens)\n`);
  }

  lines.push("", "COMMIT;", "");
  const sql = lines.join("\n");

  if (options.out) {
    const target = path.resolve(options.out);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, sql, "utf8");
    process.stderr.write(
      `wrote ${target} (${SHOWCASE_SEEDS.length} stories in ${Math.round((Date.now() - started) / 1000)}s)\n`,
    );
  } else {
    process.stdout.write(sql);
    process.stderr.write(`wrote SQL for ${SHOWCASE_SEEDS.length} stories to stdout\n`);
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
