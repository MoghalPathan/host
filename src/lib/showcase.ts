// Showcase: opt-in publishing of successful playground runs to the public gallery.
// Items store the prompt and continuation the user chose to publish; only the owner can delete them.
// Sampling parameters are typed columns (max_new_tokens, temperature, top_k), not a JSON blob.

import type { Client } from "@libsql/client";
import { dbAll, dbGet, dbRun } from "./db";
import type { AuthUser, ShowcaseItem, ShowcaseParams } from "./dto";
import { ApiError, newId } from "./http";
import { LIMITS, MODEL } from "./model-info";
import { clampShowcaseParams } from "./showcase-params";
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
  max_new_tokens: number;
  temperature: number;
  top_k: number;
  prompt_tokens: number;
  completion_tokens: number;
  created_at: number;
  hidden_at: number | null;
}

function toItem(row: ShowcaseRow, viewerId: string | null): ShowcaseItem {
  const params: ShowcaseParams = clampShowcaseParams({
    max_new_tokens: row.max_new_tokens,
    temperature: row.temperature,
    top_k: row.top_k,
  });
  return {
    id: row.id,
    title: row.title,
    prompt: row.prompt,
    continuation: row.continuation,
    params,
    prompt_tokens: Number(row.prompt_tokens ?? 0),
    completion_tokens: Number(row.completion_tokens ?? 0),
    author_name: row.author_name,
    created_at: Number(row.created_at),
    mine: Boolean(viewerId && viewerId === row.user_id),
    official: row.user_id === SHOWCASE_OFFICIAL_USER_ID,
    hidden: row.hidden_at !== null && row.hidden_at !== undefined,
  };
}

/**
 * Public gallery, newest first. Hidden stories are omitted for everyone except their owner,
 * who still sees them flagged so the removal is transparent. `viewerId` also flags own items.
 */
export async function listShowcase(db: Client, viewerId: string | null = null, limitInput = 60): Promise<ShowcaseItem[]> {
  const limit = Math.min(Math.max(Math.floor(limitInput) || 60, 1), MAX_LIMIT);
  const rows = await dbAll<ShowcaseRow>(
    db,
    `SELECT id, user_id, author_name, title, prompt, continuation,
            max_new_tokens, temperature, top_k, prompt_tokens, completion_tokens, created_at, hidden_at
       FROM showcase
      WHERE hidden_at IS NULL OR user_id = ?
      ORDER BY created_at DESC, id DESC
      LIMIT ?`,
    [viewerId, limit],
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

  const title = rawTitle || truncateChars(singleLine(rawPrompt), 58);
  const params = clampShowcaseParams(raw.params);
  const promptTokens = countTokens(rawPrompt);
  const completionTokens = countTokens(continuation);
  const id = newId("pub");
  const now = Date.now();
  const authorName = Array.from(user.name.trim() || "QrioSera user").slice(0, 60).join("");

  // The cap is enforced inside the INSERT so concurrent publishes cannot exceed it.
  const res = await dbRun(
    db,
    `INSERT INTO showcase
       (id, user_id, author_name, title, prompt, continuation, max_new_tokens, temperature, top_k,
        prompt_tokens, completion_tokens, created_at)
     SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
      WHERE (SELECT COUNT(*) FROM showcase WHERE user_id = ?) < ?`,
    [
      id,
      user.id,
      authorName,
      title,
      rawPrompt,
      continuation,
      params.max_new_tokens,
      params.temperature,
      params.top_k,
      promptTokens,
      completionTokens,
      now,
      user.id,
      SHOWCASE_MAX_PER_USER,
    ],
  );
  if (res.rowsAffected === 0) {
    throw new ApiError(
      400,
      "invalid_request_error",
      "showcase_limit_reached",
      `You can publish up to ${SHOWCASE_MAX_PER_USER} stories. Remove one from the Showcase page before adding another.`,
    );
  }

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
    hidden: false,
  };
}

/** Deletes a published story. Only its owner can remove it; returns false when nothing matched. */
export async function deleteShowcaseItem(db: Client, userId: string, id: string): Promise<boolean> {
  const existing = await dbGet<{ id: string }>(db, "SELECT id FROM showcase WHERE id = ? AND user_id = ? LIMIT 1", [
    id,
    userId,
  ]);
  if (!existing) return false;
  const res = await dbRun(db, "DELETE FROM showcase WHERE id = ? AND user_id = ?", [id, userId]);
  return res.rowsAffected > 0;
}

/* ───────────────────────────── moderation hooks ───────────────────────────── */

export const SHOWCASE_REPORT_MAX_REASON_CHARS = 300;
export const SHOWCASE_HIDDEN_REASON_MAX_CHARS = 200;
export const SHOWCASE_DEFAULT_HIDDEN_REASON = "Hidden by moderator review.";

export interface ShowcaseReportResult {
  reported: true;
  already_reported: boolean;
  open_reports: number;
}

async function openReportCount(db: Client, showcaseId: string): Promise<number> {
  const row = await dbGet<{ c: number }>(
    db,
    "SELECT COUNT(*) AS c FROM showcase_reports WHERE showcase_id = ? AND resolved_at IS NULL",
    [showcaseId],
  );
  return Number(row?.c ?? 0);
}

function normalizeReportReason(rawReason: unknown): string {
  const reason = typeof rawReason === "string" ? rawReason.replace(/\s+/g, " ").trim() : "";
  if (reason.length === 0) {
    throw new ApiError(400, "invalid_request_error", "invalid_report_reason", "Tell us briefly what is wrong with this story.", {
      param: "reason",
    });
  }
  if (Array.from(reason).length > SHOWCASE_REPORT_MAX_REASON_CHARS) {
    throw new ApiError(
      400,
      "invalid_request_error",
      "invalid_report_reason",
      `Keep the report to ${SHOWCASE_REPORT_MAX_REASON_CHARS} characters or fewer.`,
      { param: "reason" },
    );
  }
  return reason;
}

/**
 * Flags a community story for moderator review. Reports from the same reporter on the same
 * open story are de-duplicated; official starter stories and already-hidden stories are rejected.
 */
export async function reportShowcaseItem(
  db: Client,
  reporterHash: string,
  id: string,
  rawReason: unknown,
  now = Date.now(),
): Promise<ShowcaseReportResult> {
  const reason = normalizeReportReason(rawReason);
  const target = await dbGet<{ id: string; user_id: string; hidden_at: number | null }>(
    db,
    "SELECT id, user_id, hidden_at FROM showcase WHERE id = ? LIMIT 1",
    [id],
  );
  if (!target) {
    throw new ApiError(404, "invalid_request_error", "showcase_not_found", "Showcase story not found.");
  }
  if (target.user_id === SHOWCASE_OFFICIAL_USER_ID) {
    throw new ApiError(
      400,
      "invalid_request_error",
      "cannot_report_official",
      "Official starter stories are maintained by QrioSera and can’t be reported.",
    );
  }
  if (target.hidden_at !== null && target.hidden_at !== undefined) {
    throw new ApiError(
      400,
      "invalid_request_error",
      "showcase_hidden",
      "This story is already hidden from the public gallery.",
    );
  }
  const existing = await dbGet<{ id: string }>(
    db,
    `SELECT id FROM showcase_reports
      WHERE showcase_id = ? AND reporter_hash = ? AND resolved_at IS NULL
      LIMIT 1`,
    [id, reporterHash],
  );
  if (existing) {
    return { reported: true, already_reported: true, open_reports: await openReportCount(db, id) };
  }
  await dbRun(
    db,
    `INSERT INTO showcase_reports (id, showcase_id, reporter_hash, reason, created_at)
     VALUES (?, ?, ?, ?, ?)`,
    [newId("rep"), id, reporterHash.slice(0, 128), reason, now],
  );
  return { reported: true, already_reported: false, open_reports: await openReportCount(db, id) };
}

export type ShowcaseModerationAction = "hide" | "unhide" | "dismiss_reports";

export interface ShowcaseModerationResult {
  id: string;
  hidden: boolean;
  hidden_at: number | null;
  hidden_reason: string | null;
  open_reports: number;
  resolved_reports: number;
}

/**
 * Operator moderation hook: hide a story from the public gallery, restore it, or dismiss its
 * open reports. Hiding resolves open reports as `hidden`; official starter stories stay public.
 */
export async function moderateShowcaseItem(
  db: Client,
  id: string,
  action: ShowcaseModerationAction,
  rawReason?: unknown,
  now = Date.now(),
): Promise<ShowcaseModerationResult> {
  const target = await dbGet<{ id: string; user_id: string }>(
    db,
    "SELECT id, user_id FROM showcase WHERE id = ? LIMIT 1",
    [id],
  );
  if (!target) {
    throw new ApiError(404, "invalid_request_error", "showcase_not_found", "Showcase story not found.");
  }
  if (action === "hide") {
    if (target.user_id === SHOWCASE_OFFICIAL_USER_ID) {
      throw new ApiError(
        400,
        "invalid_request_error",
        "protected_account",
        "Official starter stories cannot be hidden.",
      );
    }
    const raw = typeof rawReason === "string" ? rawReason.replace(/\s+/g, " ").trim() : "";
    if (Array.from(raw).length > SHOWCASE_HIDDEN_REASON_MAX_CHARS) {
      throw new ApiError(
        400,
        "invalid_request_error",
        "invalid_reason",
        `Keep the moderator note to ${SHOWCASE_HIDDEN_REASON_MAX_CHARS} characters or fewer.`,
        { param: "reason" },
      );
    }
    const reason = raw || SHOWCASE_DEFAULT_HIDDEN_REASON;
    await dbRun(db, "UPDATE showcase SET hidden_at = COALESCE(hidden_at, ?), hidden_reason = ? WHERE id = ?", [
      now,
      reason,
      id,
    ]);
    const resolved = await dbRun(
      db,
      "UPDATE showcase_reports SET resolved_at = ?, resolution = 'hidden' WHERE showcase_id = ? AND resolved_at IS NULL",
      [now, id],
    );
    return describeModeration(db, id, Number(resolved.rowsAffected));
  }
  if (action === "unhide") {
    await dbRun(db, "UPDATE showcase SET hidden_at = NULL, hidden_reason = NULL WHERE id = ?", [id]);
    return describeModeration(db, id, 0);
  }
  if (action === "dismiss_reports") {
    const resolved = await dbRun(
      db,
      "UPDATE showcase_reports SET resolved_at = ?, resolution = 'dismissed' WHERE showcase_id = ? AND resolved_at IS NULL",
      [now, id],
    );
    return describeModeration(db, id, Number(resolved.rowsAffected));
  }
  throw new ApiError(400, "invalid_request_error", "invalid_action", "Action must be “hide”, “unhide” or “dismiss_reports”.");
}

async function describeModeration(db: Client, id: string, resolvedReports: number): Promise<ShowcaseModerationResult> {
  const row = await dbGet<{ hidden_at: number | null; hidden_reason: string | null }>(
    db,
    "SELECT hidden_at, hidden_reason FROM showcase WHERE id = ? LIMIT 1",
    [id],
  );
  return {
    id,
    hidden: row?.hidden_at !== null && row?.hidden_at !== undefined,
    hidden_at: row?.hidden_at === null || row?.hidden_at === undefined ? null : Number(row.hidden_at),
    hidden_reason: row?.hidden_reason ?? null,
    open_reports: await openReportCount(db, id),
    resolved_reports: resolvedReports,
  };
}

export const SHOWCASE_MODEL = MODEL.id;
