// GitHub integration for the QrioSera training repository and the platform repository.
// Server-only: talks to the public REST API, caches responses with ISR and never exposes a token.
// When the API is unavailable (offline build, rate limit) callers get `live: false` and render
// the static model facts instead of inventing repository data.

// GITHUB_API_URL exists so tests and local degraded-path checks can point at a mock or dead endpoint.
const API = (process.env.GITHUB_API_URL || "https://api.github.com").replace(/\/+$/, "");
const CACHE_SECONDS = 1800;

export const TRAINING_REPO = { owner: "MoghalPathan", name: "QrioSera" } as const;
export const PLATFORM_REPO = { owner: "MoghalPathan", name: "host" } as const;

export interface RepoRef {
  owner: string;
  name: string;
}

export interface RepoOverview {
  fullName: string;
  description: string | null;
  url: string;
  stars: number;
  forks: number;
  watchers: number;
  openIssues: number;
  sizeKb: number;
  language: string | null;
  license: string | null;
  defaultBranch: string;
  pushedAt: string;
  updatedAt: string;
  archived: boolean;
}

export interface RepoCommit {
  sha: string;
  shortSha: string;
  title: string;
  message: string;
  author: string;
  login: string | null;
  avatarUrl: string | null;
  date: string;
  url: string;
}

export interface RepoEntry {
  name: string;
  type: "file" | "dir";
  size: number;
}

export interface RepoSnapshot {
  live: boolean;
  fetchedAt: number;
  repo: RepoRef;
  overview: RepoOverview | null;
  commits: RepoCommit[];
  entries: RepoEntry[];
}

interface RawRepo {
  full_name?: unknown;
  description?: unknown;
  html_url?: unknown;
  stargazers_count?: unknown;
  forks_count?: unknown;
  subscribers_count?: unknown;
  open_issues_count?: unknown;
  size?: unknown;
  language?: unknown;
  license?: { spdx_id?: unknown; name?: unknown } | null;
  default_branch?: unknown;
  pushed_at?: unknown;
  updated_at?: unknown;
  archived?: unknown;
}

interface RawCommit {
  sha?: unknown;
  html_url?: unknown;
  commit?: {
    message?: unknown;
    author?: { name?: unknown; date?: unknown } | null;
  };
  author?: { login?: unknown; avatar_url?: unknown } | null;
}

interface RawEntry {
  name?: unknown;
  type?: unknown;
  size?: unknown;
}

function str(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function num(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

/** Authenticated when GITHUB_TOKEN is present (5,000 req/h instead of 60), cached for 30 minutes. */
async function githubFetch<T>(path: string): Promise<T | null> {
  const token = process.env.GITHUB_TOKEN?.trim();
  try {
    const res = await fetch(`${API}${path}`, {
      headers: {
        Accept: "application/vnd.github+json",
        "User-Agent": "qriosera-platform",
        "X-GitHub-Api-Version": "2022-11-28",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      next: { revalidate: CACHE_SECONDS },
    });
    if (!res.ok) {
      console.warn(`[github] ${path} returned HTTP ${res.status}`);
      return null;
    }
    return (await res.json()) as T;
  } catch (err) {
    console.warn(`[github] ${path} failed:`, err);
    return null;
  }
}

function normalizeOverview(raw: RawRepo | null): RepoOverview | null {
  if (!raw) return null;
  const license = raw.license && typeof raw.license === "object" ? raw.license : null;
  return {
    fullName: str(raw.full_name),
    description: typeof raw.description === "string" ? raw.description : null,
    url: str(raw.html_url),
    stars: num(raw.stargazers_count),
    forks: num(raw.forks_count),
    watchers: num(raw.subscribers_count),
    openIssues: num(raw.open_issues_count),
    sizeKb: num(raw.size),
    language: typeof raw.language === "string" ? raw.language : null,
    license: license ? str(license.spdx_id, str(license.name)) || null : null,
    defaultBranch: str(raw.default_branch, "main"),
    pushedAt: str(raw.pushed_at),
    updatedAt: str(raw.updated_at),
    archived: raw.archived === true,
  };
}

function normalizeCommits(raw: RawCommit[] | null): RepoCommit[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((item) => {
    const sha = str(item.sha);
    if (!sha) return [];
    const message = str(item.commit?.message);
    const title = message.split("\n")[0].trim() || sha.slice(0, 7);
    return [
      {
        sha,
        shortSha: sha.slice(0, 7),
        title,
        message,
        author: str(item.commit?.author?.name, "unknown"),
        login: typeof item.author?.login === "string" ? item.author.login : null,
        avatarUrl: typeof item.author?.avatar_url === "string" ? item.author.avatar_url : null,
        date: str(item.commit?.author?.date),
        url: str(item.html_url, `https://github.com/${TRAINING_REPO.owner}/${TRAINING_REPO.name}/commit/${sha}`),
      },
    ];
  });
}

function normalizeEntries(raw: RawEntry[] | null): RepoEntry[] {
  if (!Array.isArray(raw)) return [];
  const entries = raw.flatMap((item) => {
    const name = str(item.name);
    const type = item.type === "dir" ? "dir" : item.type === "file" ? "file" : null;
    if (!name || !type) return [];
    return [{ name, type, size: num(item.size) } as RepoEntry];
  });
  return entries.sort((a, b) => {
    if (a.type !== b.type) return a.type === "dir" ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
}

/**
 * Snapshot of a repository: metadata, the latest commits and the top-level tree.
 * Always resolves — a failed request yields `live: false` with empty collections.
 */
export async function getRepoSnapshot(repo: RepoRef = TRAINING_REPO, commitLimit = 8): Promise<RepoSnapshot> {
  const base = `/repos/${repo.owner}/${repo.name}`;
  const [rawRepo, rawCommits, rawEntries] = await Promise.all([
    githubFetch<RawRepo>(base),
    githubFetch<RawCommit[]>(`${base}/commits?per_page=${Math.max(1, Math.min(30, commitLimit))}`),
    githubFetch<RawEntry[]>(`${base}/contents`),
  ]);
  return {
    live: Boolean(rawRepo),
    fetchedAt: Date.now(),
    repo,
    overview: normalizeOverview(rawRepo),
    commits: normalizeCommits(rawCommits),
    entries: normalizeEntries(rawEntries),
  };
}

/** Recent commits only — used by the changelog activity panel. */
export async function getRecentCommits(repo: RepoRef, limit = 5): Promise<RepoCommit[]> {
  const raw = await githubFetch<RawCommit[]>(`/repos/${repo.owner}/${repo.name}/commits?per_page=${limit}`);
  return normalizeCommits(raw);
}

export function repoUrl(repo: RepoRef = TRAINING_REPO): string {
  return `https://github.com/${repo.owner}/${repo.name}`;
}
