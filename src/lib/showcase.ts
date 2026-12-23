// Showcase: opt-in publishing of successful playground runs to the public gallery.
// Items store the prompt and continuation the user chose to publish; only the owner can delete them.

import type { Client } from "@libsql/client";
import { dbAll, dbGet, dbRun } from "./db";
import type { AuthUser, ShowcaseItem, ShowcaseParams } from "./dto";
import { ApiError, newId } from "./http";
import { LIMITS, MODEL } from "./model-info";
import { countTokens } from "./tokenizer";

export const SHOWCASE_MAX_PER_USER = 25;
/** Reserved user id and author for the project's official starter stories. */
export const SHOWCASE_OFFICIAL_USER_ID = "official";
export const SHOWCASE_OFFICIAL_AUTHOR = "QrioSera";
const MAX_TITLE_CHARS = 70;
const MAX_CONTINUATION_CHARS = 4000;
const MAX_LIMIT = 100;

interface ShowcaseRow {
  id: string;
  user_id: string;
  author_name: string;
  title: string;
  prompt: string;
  continuation: string;
  params_json: string;
  prompt_tokens: number;
  completion_tokens: number;
  created_at: number;
}

const DEFAULT_PARAMS: ShowcaseParams = {
  max_new_tokens: LIMITS.defaultMaxNewTokens,
  temperature: LIMITS.defaultTemperature,
  top_k: LIMITS.defaultTopK,
};

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function parseParams(raw: unknown): ShowcaseParams {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ...DEFAULT_PARAMS };
  const obj = raw as Record<string, unknown>;
  return {
    max_new_tokens: Math.round(clampNumber(obj.max_new_tokens, 1, LIMITS.maxNewTokens, DEFAULT_PARAMS.max_new_tokens)),
    temperature: Math.round(clampNumber(obj.temperature, LIMITS.minTemperature, LIMITS.maxTemperature, DEFAULT_PARAMS.temperature) * 100) / 100,
    top_k: Math.round(clampNumber(obj.top_k, LIMITS.minTopK, LIMITS.maxTopK, DEFAULT_PARAMS.top_k)),
  };
}

function safeParseParams(json: string): ShowcaseParams {
  try {
    return parseParams(JSON.parse(json));
  } catch {
    return { ...DEFAULT_PARAMS };
  }
}

function toItem(row: ShowcaseRow, viewerId: string | null): ShowcaseItem {
  return {
    id: row.id,
    title: row.title,
    prompt: row.prompt,
    continuation: row.continuation,
    params: safeParseParams(row.params_json),
    prompt_tokens: Number(row.prompt_tokens ?? 0),
    completion_tokens: Number(row.completion_tokens ?? 0),
    author_name: row.author_name,
    created_at: Number(row.created_at),
    mine: Boolean(viewerId && viewerId === row.user_id),
    official: row.user_id === SHOWCASE_OFFICIAL_USER_ID,
  };
}

/** Public gallery, newest first. `viewerId` is optional and only used to flag the viewer's own items. */
export async function listShowcase(db: Client, viewerId: string | null = null, limitInput = 60): Promise<ShowcaseItem[]> {
  const limit = Math.min(Math.max(Math.floor(limitInput) || 60, 1), MAX_LIMIT);
  const rows = await dbAll<ShowcaseRow>(
    db,
    `SELECT id, user_id, author_name, title, prompt, continuation, params_json,
            prompt_tokens, completion_tokens, created_at
       FROM showcase
      ORDER BY created_at DESC
      LIMIT ?`,
    [limit],
  );
  return rows.map((row) => toItem(row, viewerId));
}

function singleLine(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function truncateChars(text: string, max: number): string {
  const chars = Array.from(text);
  if (chars.length <= max) return text;
  return `${chars.slice(0, max - 1).join("").trimEnd()}…`;
}

/** Publishes a playground run. Input is validated and token counts are recomputed server-side. */
export async function createShowcaseItem(db: Client, user: AuthUser, body: unknown): Promise<ShowcaseItem> {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new ApiError(400, "invalid_request_error", "invalid_body", "Send a JSON object with prompt and continuation.");
  }
  const raw = body as Record<string, unknown>;
  const rawPrompt = typeof raw.prompt === "string" ? raw.prompt : "";
  const continuation = typeof raw.continuation === "string" ? raw.continuation : "";
  const rawTitle = typeof raw.title === "string" ? raw.title.trim().replace(/\s+/g, " ") : "";

  if (rawPrompt.trim().length === 0) {
    throw new ApiError(400, "invalid_request_error", "invalid_prompt", "The story needs a prompt.", { param: "prompt" });
  }
  if (Array.from(rawPrompt).length > LIMITS.maxPromptChars) {
    throw new ApiError(
      400,
      "invalid_request_error",
      "prompt_too_long",
      `Prompt must be ${LIMITS.maxPromptChars} characters or fewer.`,
      { param: "prompt" },
    );
  }
  if (continuation.trim().length === 0) {
    throw new ApiError(
      400,
      "invalid_request_error",
      "invalid_continuation",
      "Only stories with a generated continuation can be published.",
      { param: "continuation" },
    );
  }
  if (Array.from(continuation).length > MAX_CONTINUATION_CHARS) {
    throw new ApiError(400, "invalid_request_error", "continuation_too_long", "That story is too long to publish.", {
      param: "continuation",
    });
  }
  if (Array.from(rawTitle).length > MAX_TITLE_CHARS) {
    throw new ApiError(
      400,
      "invalid_request_error",
      "invalid_title",
      `Title must be ${MAX_TITLE_CHARS} characters or fewer.`,
      { param: "title" },
    );
  }

  const countRow = await dbGet<{ c: number }>(db, "SELECT COUNT(*) AS c FROM showcase WHERE user_id = ?", [user.id]);
  if (Number(countRow?.c ?? 0) >= SHOWCASE_MAX_PER_USER) {
    throw new ApiError(
      400,
      "invalid_request_error",
      "showcase_limit_reached",
      `You can publish up to ${SHOWCASE_MAX_PER_USER} stories. Remove one from the Showcase page before adding another.`,
    );
  }

  const title = rawTitle || truncateChars(singleLine(rawPrompt), 58);
  const params = parseParams(raw.params);
  const promptTokens = countTokens(rawPrompt);
  const completionTokens = countTokens(continuation);
  const id = newId("pub");
  const now = Date.now();
  const authorName = user.name.trim() || "QrioSera user";

  await dbRun(
    db,
    `INSERT INTO showcase (id, user_id, author_name, title, prompt, continuation, params_json, prompt_tokens, completion_tokens, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, user.id, authorName, title, rawPrompt, continuation, JSON.stringify(params), promptTokens, completionTokens, now],
  );

  return {
    id,
    title,
    prompt: rawPrompt,
    continuation,
    params,
    prompt_tokens: promptTokens,
    completion_tokens: completionTokens,
    author_name: authorName,
    created_at: now,
    mine: true,
    official: false,
  };
}

/** Deletes a published story. Only its owner can remove it; returns false when nothing matched. */
export async function deleteShowcaseItem(db: Client, userId: string, id: string): Promise<boolean> {
  const existing = await dbGet<{ id: string }>(db, "SELECT id FROM showcase WHERE id = ? AND user_id = ? LIMIT 1", [
    id,
    userId,
  ]);
  if (!existing) return false;
  await dbRun(db, "DELETE FROM showcase WHERE id = ? AND user_id = ?", [id, userId]);
  return true;
}

export const SHOWCASE_MODEL = MODEL.id;
