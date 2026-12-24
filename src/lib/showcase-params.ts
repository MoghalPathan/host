// Showcase sampling parameters: pure parsing and clamping shared by the showcase
// repository and the legacy-schema migration. Kept free of storage imports so both can use it.

import type { ShowcaseParams } from "./dto";
import { LIMITS } from "./model-info";

export const DEFAULT_SHOWCASE_PARAMS: ShowcaseParams = {
  max_new_tokens: LIMITS.defaultMaxNewTokens,
  temperature: LIMITS.defaultTemperature,
  top_k: LIMITS.defaultTopK,
};

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

/** Clamps arbitrary input into the stored sampling range; invalid fields fall back to defaults. */
export function clampShowcaseParams(raw: unknown): ShowcaseParams {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ...DEFAULT_SHOWCASE_PARAMS };
  const obj = raw as Record<string, unknown>;
  return {
    max_new_tokens: Math.round(
      clampNumber(obj.max_new_tokens, 1, LIMITS.maxNewTokens, DEFAULT_SHOWCASE_PARAMS.max_new_tokens),
    ),
    temperature:
      Math.round(
        clampNumber(obj.temperature, LIMITS.minTemperature, LIMITS.maxTemperature, DEFAULT_SHOWCASE_PARAMS.temperature) * 100,
      ) / 100,
    top_k: Math.round(clampNumber(obj.top_k, LIMITS.minTopK, LIMITS.maxTopK, DEFAULT_SHOWCASE_PARAMS.top_k)),
  };
}

/** Parses the legacy `params_json` TEXT column, falling back to defaults on invalid JSON. */
export function parseShowcaseParamsJson(json: unknown): ShowcaseParams {
  if (typeof json !== "string") return { ...DEFAULT_SHOWCASE_PARAMS };
  try {
    return clampShowcaseParams(JSON.parse(json));
  } catch {
    return { ...DEFAULT_SHOWCASE_PARAMS };
  }
}
