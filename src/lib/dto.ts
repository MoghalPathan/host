// Shared response contracts for /v1, dashboard APIs and client components.
// These types describe the wire format; database row types live next to their queries.

// Shared request/response shapes between API routes and UI (no runtime code).

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  created_at: number;
}

export interface SessionView {
  /** Public, non-secret session id used to revoke the session from Settings. */
  id: string;
  created_at: number;
  expires_at: number;
  /** Display-only User-Agent captured when the session was created. */
  user_agent: string | null;
  /** True for the session that made the request. */
  current: boolean;
}

export interface TwoFactorStatus {
  enabled: boolean;
  recovery_codes_remaining: number;
}

export interface ApiKeyView {
  id: string;
  name: string;
  prefix: string;
  last4: string;
  created_at: number;
  last_used_at: number | null;
  revoked_at: number | null;
  rate_limit_rpm: number;
  total_requests: number;
  total_tokens: number;
  last_request_at: number | null;
}

export interface CreateKeyResponse {
  key: ApiKeyView;
  /** Full secret. Returned exactly once, immediately after creation. */
  secret: string;
}

export interface GenerationResponse {
  id: string;
  object: "generation";
  model: string;
  created: number;
  prompt: string;
  /** Newly generated text only (does not repeat the prompt). */
  text: string;
  finish_reason: "eos" | "length";
  usage: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
  latency_ms: number;
}

export interface RateCheck {
  limit: number;
  remaining: number;
  resetSeconds: number;
}

export interface PlaygroundResponse extends GenerationResponse {
  key: { id: string; name: string; prefix: string; last4: string } | null;
}

export interface DemoResponse {
  text: string;
  prompt_tokens: number;
  completion_tokens: number;
  finish_reason: "eos" | "length";
  latency_ms: number;
  remaining: number;
}

export interface UsageTotals {
  requests: number;
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
  errors: number;
  avg_latency_ms: number | null;
}

export interface UsageDay {
  date: string;
  label: string;
  requests: number;
  tokens: number;
  errors: number;
}

export interface UsageKeyStat {
  key_id: string;
  name: string;
  prefix: string;
  last4: string;
  revoked: boolean;
  requests: number;
  tokens: number;
  errors: number;
}

export interface UsageLogRow {
  id: string;
  created_at: number;
  source: string;
  status: number;
  error_code: string | null;
  prompt_tokens: number;
  completion_tokens: number;
  latency_ms: number;
  prompt_preview: string | null;
  key_id: string | null;
  key_name: string | null;
  key_prefix: string | null;
}

export interface UsageSummary {
  days: number;
  generated_at: number;
  totals: UsageTotals;
  series: UsageDay[];
  keys: UsageKeyStat[];
  recent: UsageLogRow[];
  active_keys: number;
}

export interface UpstreamStatus {
  status: "operational" | "degraded" | "unreachable";
  latency_ms: number | null;
  parameters: number | null;
  checked_at: number;
  error?: string;
}

export interface StatusResponse {
  platform: "operational";
  upstream: UpstreamStatus;
  model: { id: string; name: string };
  limits: { requests_per_minute: number; requests_per_day: number; max_new_tokens: number };
  checked_at: number;
  /** Public aggregate telemetry for the Mission Control page (counts only, 429s excluded). */
  stats: PlatformStats;
}

export interface PlatformStats {
  /** All generations that reached the model gateway (API, playground and public demo), excluding 429s. */
  total_requests: number;
  successful_generations: number;
  completion_tokens: number;
  avg_latency_ms: number | null;
  requests_24h: number;
  first_request_at: number | null;
}

export interface ShowcaseParams {
  max_new_tokens: number;
  temperature: number;
  top_k: number;
}

export interface ShowcaseItem {
  id: string;
  title: string;
  prompt: string;
  continuation: string;
  params: ShowcaseParams;
  prompt_tokens: number;
  completion_tokens: number;
  author_name: string;
  created_at: number;
  /** True when the signed-in viewer published this item. */
  mine: boolean;
  /** True for project-maintained starter examples (`user_id = "official"`). */
  official: boolean;
  /** True when moderation has hidden this story from the public gallery (visible to its owner only). */
  hidden: boolean;
}

export interface TokenizeResponse {
  object: "token_list";
  model: string;
  count: number;
  ids: number[];
  tokens: string[];
}

export interface ApiErrorBody {
  error: {
    message: string;
    type: string;
    code: string;
    param?: string;
  };
}
