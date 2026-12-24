// OpenAPI builder and route contract tests.

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, it } from "node:test";
import { buildOpenApiSpec } from "../src/lib/openapi";
import { LIMITS, MODEL } from "../src/lib/model-info";
import { GET, OPTIONS } from "../src/app/v1/openapi.json/route";

const pkg = JSON.parse(fs.readFileSync(path.join(process.cwd(), "package.json"), "utf8")) as { version: string };
const realSiteUrl = process.env.NEXT_PUBLIC_SITE_URL;

afterEach(() => {
  if (realSiteUrl === undefined) delete process.env.NEXT_PUBLIC_SITE_URL;
  else process.env.NEXT_PUBLIC_SITE_URL = realSiteUrl;
});

describe("buildOpenApiSpec", () => {
  const spec = buildOpenApiSpec("https://qriosera.example");

  it("is an OpenAPI 3.1 document with the package version and origin", () => {
    assert.equal(spec.openapi, "3.1.0");
    assert.equal(spec.info.version, pkg.version);
    assert.equal(spec.info.title, "QrioSera Platform API");
    assert.equal(spec.info.license.identifier, MODEL.license);
    assert.deepEqual(spec.servers, [{ url: "https://qriosera.example", description: "This deployment" }]);
    assert.deepEqual(spec.security, [{ bearerAuth: [] }]);
  });

  it("documents the three public endpoints and their operations", () => {
    assert.deepEqual(Object.keys(spec.paths), ["/v1/generations", "/v1/tokenize", "/v1/models"]);
    assert.equal(spec.paths["/v1/generations"].post.operationId, "createGeneration");
    assert.equal(spec.paths["/v1/generations"].options.operationId, "generationsPreflight");
    assert.equal(spec.paths["/v1/tokenize"].post.operationId, "tokenizeText");
    assert.equal(spec.paths["/v1/tokenize"].get.operationId, "tokenizeInfo");
    assert.equal(spec.paths["/v1/models"].get.operationId, "listModels");
  });

  it("derives limits, defaults, model facts and error codes from shared constants", () => {
    const post = spec.paths["/v1/generations"].post;
    const request = spec.components.schemas.GenerationRequest;
    assert.equal(request.properties.prompt.maxLength, LIMITS.maxPromptChars);
    assert.equal(request.properties.max_new_tokens.maximum, LIMITS.maxNewTokens);
    assert.equal(request.properties.max_new_tokens.default, LIMITS.defaultMaxNewTokens);
    assert.equal(request.properties.temperature.minimum, LIMITS.minTemperature);
    assert.equal(request.properties.temperature.maximum, LIMITS.maxTemperature);
    assert.equal(request.properties.temperature.default, LIMITS.defaultTemperature);
    assert.equal(request.properties.top_k.minimum, LIMITS.minTopK);
    assert.equal(request.properties.top_k.maximum, LIMITS.maxTopK);
    assert.equal(request.properties.top_k.default, LIMITS.defaultTopK);

    assert.equal(post.requestBody.content["application/json"].examples.story.value.max_new_tokens, LIMITS.defaultMaxNewTokens);
    for (const status of ["200", "400", "401", "413", "429", "502", "503", "504"]) {
      assert.ok(status in post.responses, `missing ${status} response`);
    }
    assert.equal(spec.paths["/v1/tokenize"].post.requestBody.content["application/json"].schema.$ref, "#/components/schemas/TokenizeRequest");
    assert.equal(spec.components.schemas.TokenizeRequest.properties.text.maxLength, 10_000);

    const modelSchema = spec.components.schemas.Model.properties;
    assert.equal(modelSchema.id.const, MODEL.id);
    // The catalog returns live facts; the schema only fixes the field types.
    assert.equal(modelSchema.parameters.type, "integer");
    assert.equal(modelSchema.id.type, "string");
    assert.equal(spec.components.schemas.Generation.properties.model.const, MODEL.id);
    assert.equal(spec.components.schemas.Generation.properties.finish_reason.enum.length, 2);
    assert.deepEqual(spec.components.schemas.Error.properties.error.properties.type.enum, [
      "invalid_request_error",
      "authentication_error",
      "rate_limit_error",
      "upstream_error",
      "api_error",
    ]);
  });

  it("is JSON-serializable without undefined values", () => {
    const roundTrip = JSON.parse(JSON.stringify(spec));
    assert.deepEqual(roundTrip, spec);
  });
});

describe("/v1/openapi.json route", () => {
  it("serves the spec with CORS and cache headers", async () => {
    process.env.NEXT_PUBLIC_SITE_URL = "https://qriosera.test/";
    const res = await GET();
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("access-control-allow-origin"), "*");
    assert.equal(res.headers.get("cache-control"), "public, max-age=300, s-maxage=300");
    const body = await res.json();
    assert.equal(body.openapi, "3.1.0");
    assert.equal(body.info.version, pkg.version);
    assert.equal(body.servers[0].url, "https://qriosera.test");
    assert.deepEqual(Object.keys(body.paths), ["/v1/generations", "/v1/tokenize", "/v1/models"]);
  });

  it("answers OPTIONS with a 204 preflight", () => {
    const res = OPTIONS();
    assert.equal(res.status, 204);
    assert.equal(res.headers.get("access-control-allow-methods"), "GET, HEAD, POST, OPTIONS");
  });
});
