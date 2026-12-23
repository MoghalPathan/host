#!/usr/bin/env node
// Production smoke / uptime probe, used by the hourly Uptime workflow and manual checks.
// Usage: node scripts/smoke.mjs [baseUrl]   (default https://qriosera.duckdns.org)

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const pkg = JSON.parse(fs.readFileSync(path.join(here, "..", "package.json"), "utf8"));
const BASE = (process.argv[2] || process.env.BASE_URL || process.env.BASE || "https://qriosera.duckdns.org").replace(/\/+$/, "");
const TIMEOUT_MS = Number(process.env.SMOKE_TIMEOUT_MS || 20_000);
const UA = "qriosera-smoke/1.0";

const results = [];

async function check(name, fn) {
  try {
    const detail = await fn();
    results.push({ name, ok: true });
    console.log(`ok   ${name}${detail ? ` — ${detail}` : ""}`);
  } catch (err) {
    results.push({ name, ok: false });
    console.log(`FAIL ${name} — ${err?.message || err}`);
  }
}

async function request(pathname, accept = "application/json") {
  const res = await fetch(BASE + pathname, {
    headers: { accept, "user-agent": UA },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res;
}

async function json(pathname) {
  const res = await request(pathname);
  return res.json();
}

async function text(pathname, accept = "text/plain") {
  const res = await request(pathname, accept);
  return res.text();
}

await check("platform liveness /api/health", async () => {
  const body = await json("/api/health");
  if (body?.ok !== true || body?.service !== "qriosera-platform") {
    throw new Error(`unexpected body ${JSON.stringify(body).slice(0, 120)}`);
  }
});

await check("model server /health", async () => {
  const body = await json("/health");
  if (body?.status !== "ok" || !(Number(body?.parameters) > 0)) {
    throw new Error(`unexpected body ${JSON.stringify(body).slice(0, 120)}`);
  }
  return `${(body.parameters / 1_000_000).toFixed(1)}M parameters`;
});

await check("/api/status reports platform + upstream operational", async () => {
  const body = await json("/api/status");
  if (body?.platform !== "operational" || body?.upstream?.status !== "operational") {
    throw new Error(`platform=${body?.platform} upstream=${body?.upstream?.status}`);
  }
  return `${body.model?.id}, upstream ${body.upstream.latency_ms} ms`;
});

await check("OpenAPI spec matches package version", async () => {
  const body = await json("/v1/openapi.json");
  if (body?.openapi !== "3.1.0" || body?.info?.version !== pkg.version) {
    throw new Error(`openapi=${body?.openapi} version=${body?.info?.version} expected=${pkg.version}`);
  }
  return `v${body.info.version}`;
});

await check("/model page renders", async () => {
  const html = await text("/model", "text/html");
  if (!html.includes("QrioSera")) throw new Error("QrioSera wordmark missing from HTML");
});

await check("docs render the platform health probe", async () => {
  const html = await text("/docs", "text/html");
  if (!html.includes("/api/health") || !html.includes("/v1/openapi.json")) {
    throw new Error("docs still missing /api/health or the OpenAPI link");
  }
});

await check("sitemap.xml lists public pages", async () => {
  const xml = await text("/sitemap.xml", "application/xml");
  if (!xml.includes("<urlset") || !xml.includes(`${BASE}/docs`)) throw new Error("unexpected sitemap");
});

await check("robots.txt points at the sitemap", async () => {
  const body = await text("/robots.txt");
  if (!body.includes(`Sitemap: ${BASE}/sitemap.xml`)) throw new Error("sitemap directive missing");
});

await check("Open Graph share image is a PNG", async () => {
  const res = await request("/opengraph-image", "image/png");
  const type = res.headers.get("content-type") || "";
  const bytes = new Uint8Array(await res.arrayBuffer());
  const png = bytes.length > 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
  if (!type.startsWith("image/png") || !png) throw new Error(`content-type=${type} png=${png}`);
  return `${Math.round(bytes.length / 1024)} KB`;
});

const failed = results.filter((r) => !r.ok);
if (failed.length > 0) {
  console.error(`\n${failed.length} of ${results.length} checks failed for ${BASE}`);
  process.exit(1);
}
console.log(`\nall ${results.length} checks passed for ${BASE}`);
