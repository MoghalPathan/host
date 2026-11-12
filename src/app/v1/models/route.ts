import { CORS_HEADERS, corsPreflight, jsonOk } from "@/lib/http";
import { LIMITS, MODEL } from "@/lib/model-info";

export const dynamic = "force-dynamic";

export function OPTIONS() {
  return corsPreflight();
}

/** GET /v1/models — public model catalog (no authentication required). */
export async function GET() {
  return jsonOk(
    {
      object: "list",
      data: [
        {
          id: MODEL.id,
          object: "model",
          created: 1735689600,
          owned_by: MODEL.ownedBy,
          name: MODEL.name,
          description: MODEL.description,
          license: MODEL.license,
          parameters: MODEL.params,
          context_window: MODEL.context,
          vocab_size: MODEL.vocab,
          max_output_tokens: LIMITS.maxNewTokens,
          max_prompt_characters: LIMITS.maxPromptChars,
          endpoints: ["/v1/generations", "/v1/tokenize"],
        },
      ],
    },
    { headers: CORS_HEADERS },
  );
}
