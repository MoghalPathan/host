import { checkUpstreamHealth } from "@/lib/gateway";
import { getDb } from "@/lib/db";
import { jsonError, jsonOk, toApiError } from "@/lib/http";
import { LIMITS, MODEL } from "@/lib/model-info";
import { getPublicPlatformStats } from "@/lib/usage";
import type { PlatformStats, StatusResponse } from "@/lib/dto";

export const dynamic = "force-dynamic";

const EMPTY_STATS: PlatformStats = {
  total_requests: 0,
  successful_generations: 0,
  completion_tokens: 0,
  avg_latency_ms: null,
  requests_24h: 0,
  first_request_at: null,
};

/** Public status for the landing page, docs, Mission Control and dashboards. Checks the upstream live. */
export async function GET() {
  try {
    const [health, stats] = await Promise.all([
      checkUpstreamHealth(),
      getDb()
        .then((db) => getPublicPlatformStats(db))
        .catch(() => EMPTY_STATS),
    ]);
    const checkedAt = Date.now();
    const body: StatusResponse = {
      platform: "operational",
      upstream: {
        status: health.ok ? "operational" : health.latencyMs !== null ? "degraded" : "unreachable",
        latency_ms: health.latencyMs,
        parameters: health.parameters ?? (health.ok ? MODEL.params : null),
        checked_at: checkedAt,
        ...(health.error ? { error: health.error } : {}),
      },
      model: { id: MODEL.id, name: MODEL.name },
      limits: {
        requests_per_minute: LIMITS.requestsPerMinute,
        requests_per_day: LIMITS.requestsPerDay,
        max_new_tokens: LIMITS.maxNewTokens,
      },
      checked_at: checkedAt,
      stats,
    };
    return jsonOk(body);
  } catch (err) {
    return jsonError(toApiError(err));
  }
}
