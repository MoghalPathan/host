// SEO metadata routes: sitemap, robots and the generated share image.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import sitemap, { sitemapOrigin } from "../src/app/sitemap";
import robots from "../src/app/robots";
import { OG_CONTENT_TYPE, OG_SIZE } from "../src/lib/og-meta";
import { SITE } from "../src/lib/model-info";

describe("sitemap", () => {
  const origin = sitemapOrigin();
  const entries = sitemap();
  const urls = entries.map((entry) => entry.url);

  it("uses the configured or fallback public origin", () => {
    const expected = (process.env.NEXT_PUBLIC_SITE_URL || SITE.fallbackOrigin).replace(/\/+$/, "");
    assert.equal(origin, expected);
  });

  it("lists every public page and docs section with absolute URLs", () => {
    assert.equal(urls.length, 15);
    assert.ok(urls.includes(`${origin}/`));
    for (const path of [
      "/docs",
      "/docs/authentication",
      "/docs/generations",
      "/docs/tokenize",
      "/docs/models",
      "/docs/rate-limits",
      "/docs/errors",
      "/docs/examples",
      "/docs/training",
      "/playground",
      "/model",
      "/showcase",
      "/status",
      "/changelog",
    ]) {
      assert.ok(urls.includes(`${origin}${path}`), `missing ${path}`);
    }
  });

  it("keeps private screens out and gives every entry a date and priority", () => {
    for (const url of urls) {
      assert.ok(!/\/(dashboard|login|signup|api|v1)(\/|$)/.test(new URL(url).pathname), `private route leaked: ${url}`);
    }
    for (const entry of entries) {
      assert.ok(entry.lastModified instanceof Date);
      assert.ok(typeof entry.priority === "number" && entry.priority > 0 && entry.priority <= 1);
    }
  });
});

describe("robots", () => {
  it("allows the public site, disallows private areas and points at the sitemap", () => {
    const { rules, sitemap: sitemapUrl, host } = robots();
    const rule = Array.isArray(rules) ? rules[0] : rules;
    assert.ok(rule);
    const allow = Array.isArray(rule.allow) ? rule.allow : [rule.allow];
    const disallow = Array.isArray(rule.disallow) ? rule.disallow : [rule.disallow];
    assert.ok(allow.includes("/"));
    assert.ok(allow.includes("/v1/openapi.json"));
    for (const path of ["/api/", "/dashboard", "/login", "/signup", "/v1/"]) {
      assert.ok(disallow.includes(path), `missing disallow ${path}`);
    }
    assert.equal(sitemapUrl, `${sitemapOrigin()}/sitemap.xml`);
    assert.equal(host, sitemapOrigin());
  });
});

describe("Open Graph image metadata", () => {
  it("targets the standard 1200x630 PNG card", () => {
    assert.deepEqual(OG_SIZE, { width: 1200, height: 630 });
    assert.equal(OG_CONTENT_TYPE, "image/png");
  });
});
