import { checkUpstreamHealth } from "@/lib/gateway";
import { jsonError, jsonOk, toApiError } from "@/lib/http";
import { LIMITS, MODEL } from "@/lib/model-info";
import type { StatusResponse } from "@/lib/dto";

export const dynamic = "force-dynamic";

/** Public status for the landing page, docs and dashboards. Checks the upstream live. */
export async function GET() {
  try {
    const health = await checkUpstreamHealth();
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
    };
    return jsonOk(body);
  } catch (err) {
    return jsonError(toApiError(err));
  }
}
