// GET /v1/openapi.json — machine-readable description of the public API.
// Generated from the same constants the routes validate against, so limits and defaults
// cannot drift from the implementation.

import { CORS_HEADERS, corsPreflight, jsonOk } from "@/lib/http";
import { LIMITS, MODEL } from "@/lib/model-info";
import { getBaseUrl } from "@/lib/site";

export const dynamic = "force-dynamic";

export function OPTIONS() {
  return corsPreflight();
}

export async function GET() {
  const baseUrl = await getBaseUrl();

  const errorResponse = (description: string) => ({
    description,
    content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } },
  });

  return jsonOk(
    {
      openapi: "3.1.0",
      info: {
        title: "QrioSera Platform API",
        version: "0.2.0",
        summary: `Developer API for ${MODEL.name}, a ${(MODEL.params / 1_000_000).toFixed(1)}M-parameter story model trained from scratch.`,
        description:
          "Authenticate with an API key (`Authorization: Bearer qs_live_…`) created in the dashboard. `text` in a generation response is the continuation only. Rate limits: " +
          `${LIMITS.requestsPerMinute} requests/minute per key and ${LIMITS.requestsPerDay} requests per rolling 24 hours per account. 429 responses include Retry-After.`,
        license: { name: MODEL.license, identifier: MODEL.license },
        contact: { name: "Naved Korabu", url: "https://navedkorabu.vercel.app" },
      },
      servers: [{ url: baseUrl, description: "This deployment" }],
      security: [{ bearerAuth: [] }],
      tags: [
        { name: "Generations", description: "Continue a story with QrioSera-1." },
        { name: "Tokens", description: "Exact byte-level BPE tokenization, computed locally." },
        { name: "Models", description: "Model catalog and capabilities." },
      ],
      paths: {
        "/v1/generations": {
          post: {
            operationId: "createGeneration",
            tags: ["Generations"],
            summary: "Generate a continuation",
            description:
              "Validates the prompt and sampling parameters, enforces per-key and per-account limits, calls the model server and returns the newly generated text.",
            security: [{ bearerAuth: [] }],
            requestBody: {
              required: true,
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/GenerationRequest" },
                  examples: {
                    story: {
                      summary: "Continue a story",
                      value: {
                        prompt: "Once upon a time, a little robot named Pip",
                        max_new_tokens: LIMITS.defaultMaxNewTokens,
                        temperature: LIMITS.defaultTemperature,
                        top_k: LIMITS.defaultTopK,
                      },
                    },
                  },
                },
              },
            },
            responses: {
              "200": {
                description: "The continuation and its token usage.",
                headers: {
                  "x-request-id": { schema: { type: "string" }, description: "Equals the generation id." },
                  "x-ratelimit-limit-requests": { schema: { type: "integer" } },
                  "x-ratelimit-remaining-requests": { schema: { type: "integer" } },
                  "x-ratelimit-reset-requests": { schema: { type: "integer" }, description: "Seconds until the window resets." },
                },
                content: { "application/json": { schema: { $ref: "#/components/schemas/Generation" } } },
              },
              "400": errorResponse("Invalid request parameters."),
              "401": errorResponse("Missing, invalid or revoked API key."),
              "413": errorResponse("Request body exceeds 32 KB."),
              "429": errorResponse("Rate limit or daily quota exceeded."),
              "502": errorResponse("The model server returned an error or was unreachable."),
              "503": errorResponse("The model server is busy."),
              "504": errorResponse("The model server did not finish within 100 seconds."),
            },
          },
          options: {
            operationId: "generationsPreflight",
            summary: "CORS preflight",
            security: [],
            responses: { "204": { description: "CORS headers for browser callers." } },
          },
        },
        "/v1/tokenize": {
          post: {
            operationId: "tokenizeText",
            tags: ["Tokens"],
            summary: "Tokenize text with the model tokenizer",
            description:
              "Runs the exact byte-level BPE tokenizer used in training. Local and free: it never calls the model and does not count toward generation quotas.",
            security: [{ bearerAuth: [] }],
            requestBody: {
              required: true,
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/TokenizeRequest" },
                  examples: { sample: { summary: "Ten tokens", value: { text: "Once upon a time, a little robot named Pip" } } },
                },
              },
            },
            responses: {
              "200": {
                description: "Token ids, token strings and the exact count.",
                content: { "application/json": { schema: { $ref: "#/components/schemas/TokenList" } } },
              },
              "400": errorResponse("Missing, empty or oversized text (10,000 code points max)."),
              "401": errorResponse("Missing, invalid or revoked API key."),
              "413": errorResponse("Request body exceeds 64 KB."),
            },
          },
          get: {
            operationId: "tokenizeInfo",
            tags: ["Tokens"],
            summary: "Describe the tokenizer",
            security: [],
            responses: {
              "200": { description: "Vocabulary size, merge count and limits." },
            },
          },
        },
        "/v1/models": {
          get: {
            operationId: "listModels",
            tags: ["Models"],
            summary: "List models",
            security: [],
            responses: {
              "200": {
                description: "The model catalog.",
                content: {
                  "application/json": {
                    schema: {
                      type: "object",
                      required: ["object", "data"],
                      properties: {
                        object: { type: "string", const: "list" },
                        data: { type: "array", items: { $ref: "#/components/schemas/Model" } },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
      components: {
        securitySchemes: {
          bearerAuth: {
            type: "http",
            scheme: "bearer",
            bearerFormat: "qs_live_…",
            description: "Create a key at /dashboard/keys. The secret is shown once and stored only as a hash.",
          },
        },
        schemas: {
          GenerationRequest: {
            type: "object",
            required: ["prompt"],
            properties: {
              prompt: {
                type: "string",
                minLength: 1,
                maxLength: LIMITS.maxPromptChars,
                description: `Story opening. ${LIMITS.maxPromptChars} code points max, must contain a non-whitespace character.`,
              },
              max_new_tokens: {
                type: "integer",
                minimum: 1,
                maximum: LIMITS.maxNewTokens,
                default: LIMITS.defaultMaxNewTokens,
                description: "Upper bound on newly generated tokens.",
              },
              temperature: {
                type: "number",
                minimum: LIMITS.minTemperature,
                maximum: LIMITS.maxTemperature,
                default: LIMITS.defaultTemperature,
              },
              top_k: {
                type: "integer",
                minimum: LIMITS.minTopK,
                maximum: LIMITS.maxTopK,
                default: LIMITS.defaultTopK,
              },
            },
            additionalProperties: true,
          },
          Generation: {
            type: "object",
            required: ["id", "object", "model", "created", "prompt", "text", "finish_reason", "usage", "latency_ms"],
            properties: {
              id: { type: "string", examples: ["gen_9f2c1a7b3d4e"] },
              object: { type: "string", const: "generation" },
              model: { type: "string", const: MODEL.id },
              created: { type: "integer", description: "Unix epoch milliseconds." },
              prompt: { type: "string" },
              text: { type: "string", description: "The continuation only; the prompt is not repeated." },
              finish_reason: { type: "string", enum: ["eos", "length"] },
              usage: {
                type: "object",
                required: ["prompt_tokens", "completion_tokens", "total_tokens"],
                properties: {
                  prompt_tokens: { type: "integer" },
                  completion_tokens: { type: "integer" },
                  total_tokens: { type: "integer" },
                },
              },
              latency_ms: { type: "integer" },
            },
          },
          TokenizeRequest: {
            type: "object",
            required: ["text"],
            properties: {
              text: { type: "string", maxLength: 10_000, description: "Text to tokenize (10,000 code points max)." },
            },
            additionalProperties: true,
          },
          TokenList: {
            type: "object",
            required: ["object", "model", "count", "ids", "tokens"],
            properties: {
              object: { type: "string", const: "token_list" },
              model: { type: "string", const: MODEL.id },
              count: { type: "integer" },
              ids: { type: "array", items: { type: "integer" } },
              tokens: { type: "array", items: { type: "string" } },
            },
          },
          Model: {
            type: "object",
            properties: {
              id: { type: "string", const: MODEL.id },
              object: { type: "string", const: "model" },
              created: { type: "integer" },
              owned_by: { type: "string" },
              name: { type: "string" },
              description: { type: "string" },
              license: { type: "string" },
              parameters: { type: "integer" },
              context_window: { type: "integer" },
              vocab_size: { type: "integer" },
              max_output_tokens: { type: "integer" },
              max_prompt_characters: { type: "integer" },
              endpoints: { type: "array", items: { type: "string" } },
            },
          },
          Error: {
            type: "object",
            required: ["error"],
            properties: {
              error: {
                type: "object",
                required: ["type", "code", "message"],
                properties: {
                  type: {
                    type: "string",
                    enum: ["invalid_request_error", "authentication_error", "rate_limit_error", "upstream_error", "api_error"],
                  },
                  code: { type: "string", examples: ["invalid_value", "invalid_api_key", "rate_limit_exceeded"] },
                  message: { type: "string" },
                  param: { type: "string" },
                },
              },
            },
          },
        },
      },
    },
    { headers: { ...CORS_HEADERS, "Cache-Control": "public, max-age=300, s-maxage=300" } },
  );
}
