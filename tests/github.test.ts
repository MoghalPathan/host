// GitHub integration tests: normalization, token header and graceful `live: false` fallbacks.

import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import {
  getRecentCommits,
  getRepoSnapshot,
  PLATFORM_REPO,
  repoUrl,
  TRAINING_REPO,
} from "../src/lib/github";

const realFetch = globalThis.fetch;
const realToken = process.env.GITHUB_TOKEN;

function stubFetch(handler: (url: string, init?: RequestInit) => Response | Promise<Response>) {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, init });
    return handler(url, init);
  }) as typeof fetch;
  return calls;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const REPO = {
  full_name: "MoghalPathan/QrioSera",
  description: "A 29.4M-parameter story model trained from scratch",
  html_url: "https://github.com/MoghalPathan/QrioSera",
  stargazers_count: 12,
  forks_count: 3,
  subscribers_count: 4,
  open_issues_count: 1,
  size: 2048,
  language: "Python",
  license: { spdx_id: "Apache-2.0", name: "Apache License 2.0" },
  default_branch: "main",
  pushed_at: "2026-12-21T10:00:00Z",
  updated_at: "2026-12-21T10:00:00Z",
  archived: false,
};

const COMMITS = [
  {
    sha: "abcdef1234567890",
    html_url: "https://github.com/MoghalPathan/QrioSera/commit/abcdef1234567890",
    commit: {
      message: "Train tokenizer\n\nLonger body text",
      author: { name: "NAVED", date: "2026-12-20T09:00:00Z" },
    },
    author: { login: "MoghalPathan", avatar_url: "https://avatars.example/x.png" },
  },
  {
    sha: "1234567890abcdef",
    commit: { message: "   ", author: { name: "Ghost", date: "2026-12-19T09:00:00Z" } },
    author: null,
  },
  { sha: "" },
];

const ENTRIES = [
  { name: "README.md", type: "file", size: 100 },
  { name: "training", type: "dir", size: 0 },
  { name: "src", type: "dir", size: 0 },
  { name: ".gitignore", type: "file", size: 12 },
  { name: "weird-link", type: "symlink", size: 0 },
  { type: "file", size: 1 },
];

afterEach(() => {
  globalThis.fetch = realFetch;
  if (realToken === undefined) delete process.env.GITHUB_TOKEN;
  else process.env.GITHUB_TOKEN = realToken;
});

describe("getRepoSnapshot", () => {
  it("normalizes overview, commits and tree from the public API", async () => {
    delete process.env.GITHUB_TOKEN;
    const calls = stubFetch((url) => {
      if (url.endsWith("/commits?per_page=10")) return json(COMMITS);
      if (url.endsWith("/contents")) return json(ENTRIES);
      return json(REPO);
    });

    const snapshot = await getRepoSnapshot(TRAINING_REPO, 10);
    assert.equal(snapshot.live, true);
    assert.deepEqual(snapshot.repo, TRAINING_REPO);
    assert.equal(typeof snapshot.fetchedAt, "number");
    assert.equal(calls.length, 3);
    assert.ok(calls.every((c) => c.url.startsWith("https://api.github.com/repos/MoghalPathan/QrioSera")));
    assert.ok(calls.every((c) => (c.init?.headers as Record<string, string>).Accept === "application/vnd.github+json"));
    assert.ok(calls.every((c) => !(c.init?.headers as Record<string, string>).Authorization));

    assert.deepEqual(snapshot.overview, {
      fullName: "MoghalPathan/QrioSera",
      description: "A 29.4M-parameter story model trained from scratch",
      url: "https://github.com/MoghalPathan/QrioSera",
      stars: 12,
      forks: 3,
      watchers: 4,
      openIssues: 1,
      sizeKb: 2048,
      language: "Python",
      license: "Apache-2.0",
      defaultBranch: "main",
      pushedAt: "2026-12-21T10:00:00Z",
      updatedAt: "2026-12-21T10:00:00Z",
      archived: false,
    });

    assert.equal(snapshot.commits.length, 2);
    assert.equal(snapshot.commits[0].shortSha, "abcdef1");
    assert.equal(snapshot.commits[0].title, "Train tokenizer");
    assert.equal(snapshot.commits[0].author, "NAVED");
    assert.equal(snapshot.commits[0].login, "MoghalPathan");
    assert.equal(snapshot.commits[0].avatarUrl, "https://avatars.example/x.png");
    assert.equal(snapshot.commits[0].url, "https://github.com/MoghalPathan/QrioSera/commit/abcdef1234567890");
    assert.equal(snapshot.commits[1].title, "1234567");
    assert.equal(snapshot.commits[1].login, null);
    assert.equal(snapshot.commits[1].author, "Ghost");
    assert.equal(snapshot.commits[1].url, "https://github.com/MoghalPathan/QrioSera/commit/1234567890abcdef");

    assert.deepEqual(snapshot.entries, [
      { name: "src", type: "dir", size: 0 },
      { name: "training", type: "dir", size: 0 },
      { name: ".gitignore", type: "file", size: 12 },
      { name: "README.md", type: "file", size: 100 },
    ]);
  });

  it("sends GITHUB_TOKEN as a Bearer header only when configured", async () => {
    process.env.GITHUB_TOKEN = "  ghp_test_token  ";
    const calls = stubFetch(() => json(REPO));
    await getRepoSnapshot(TRAINING_REPO, 1);
    assert.ok(calls.every((c) => (c.init?.headers as Record<string, string>).Authorization === "Bearer ghp_test_token"));
    assert.ok(calls.some((c) => c.url.endsWith("/commits?per_page=1")));
  });

  it("degrades to live:false with empty collections on rate limits or network failure", async () => {
    stubFetch(() => json({ message: "API rate limit exceeded" }, 403));
    const limited = await getRepoSnapshot(TRAINING_REPO);
    assert.equal(limited.live, false);
    assert.equal(limited.overview, null);
    assert.deepEqual(limited.commits, []);
    assert.deepEqual(limited.entries, []);
    assert.deepEqual(limited.repo, TRAINING_REPO);

    stubFetch(() => {
      throw new TypeError("fetch failed");
    });
    const offline = await getRepoSnapshot(TRAINING_REPO);
    assert.equal(offline.live, false);
    assert.equal(offline.overview, null);
    assert.deepEqual(offline.commits, []);
    assert.deepEqual(offline.entries, []);
  });

  it("keeps live:true when only some requests fail", async () => {
    stubFetch((url) => {
      if (url.endsWith("/commits?per_page=8")) return json({ message: "rate limited" }, 403);
      if (url.endsWith("/contents")) throw new TypeError("fetch failed");
      return json({ ...REPO, license: { name: "MIT" }, language: null, description: null, stargazers_count: "12" });
    });
    const snapshot = await getRepoSnapshot(TRAINING_REPO);
    assert.equal(snapshot.live, true);
    assert.equal(snapshot.overview?.license, "MIT");
    assert.equal(snapshot.overview?.language, null);
    assert.equal(snapshot.overview?.description, null);
    assert.equal(snapshot.overview?.stars, 0);
    assert.deepEqual(snapshot.commits, []);
    assert.deepEqual(snapshot.entries, []);
  });

  it("normalizes a sparse repository payload without throwing", async () => {
    stubFetch(() => json({}));
    const snapshot = await getRepoSnapshot(PLATFORM_REPO);
    assert.equal(snapshot.live, true);
    assert.equal(snapshot.overview?.fullName, "");
    assert.equal(snapshot.overview?.defaultBranch, "main");
    assert.equal(snapshot.overview?.stars, 0);
    assert.equal(snapshot.overview?.archived, false);
    assert.deepEqual(snapshot.commits, []);
    assert.deepEqual(snapshot.entries, []);
  });
});

describe("getRecentCommits and repoUrl", () => {
  it("returns normalized commits and falls back to an empty list", async () => {
    const calls = stubFetch(() => json(COMMITS));
    const commits = await getRecentCommits(PLATFORM_REPO, 5);
    assert.equal(calls[0].url, "https://api.github.com/repos/MoghalPathan/host/commits?per_page=5");
    assert.equal(commits.length, 2);
    assert.equal(commits[0].title, "Train tokenizer");

    stubFetch(() => new Response("down", { status: 503 }));
    assert.deepEqual(await getRecentCommits(PLATFORM_REPO, 5), []);
  });

  it("builds repository URLs", () => {
    assert.equal(repoUrl(), "https://github.com/MoghalPathan/QrioSera");
    assert.equal(repoUrl(PLATFORM_REPO), "https://github.com/MoghalPathan/host");
  });
});
